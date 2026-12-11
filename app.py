from datetime import date, timedelta
from decimal import Decimal
from flask import Flask, jsonify, request, render_template
import mysql.connector
from mysql.connector import Error

# ---- CHANGE YOUR MYSQL PASSWORD HERE ----
DB = dict(host='localhost', user='root', password='1234', database='library_db')
FINE_PER_DAY = 5   # Rs. per day after due date
LOAN_DAYS = 14

app = Flask(__name__)
app.json.default = lambda o: float(o) if isinstance(o, Decimal) else o.isoformat()


def run(sql, args=(), write=False):
    """Run one query. SELECT returns rows; INSERT/UPDATE/DELETE commits."""
    con = mysql.connector.connect(**DB)
    cur = con.cursor(dictionary=True)
    try:
        cur.execute(sql, args)
        if write:
            con.commit()
            return cur.lastrowid
        return cur.fetchall()
    finally:
        cur.close(); con.close()


@app.errorhandler(Error)
def db_error(e):
    msg = str(e)
    if e.errno == 1062: msg = 'Duplicate value: ISBN / USN / Email already exists.'
    elif e.errno == 1451: msg = 'Cannot delete: this record is used in issue records.'
    elif e.errno == 3819: msg = 'Invalid copies value (check total / available copies).'
    return jsonify(error=msg), 400


def like(): return '%' + request.args.get('q', '') + '%'


@app.route('/')
def home(): return render_template('index.html')


# ---------------- Dashboard ----------------
@app.route('/api/dashboard')
def dashboard():
    stats = run("""SELECT
      (SELECT COUNT(*) FROM books) total_books,
      (SELECT COUNT(*) FROM students) total_students,
      (SELECT COALESCE(SUM(available_copies),0) FROM books) available_books,
      (SELECT COUNT(*) FROM issues WHERE return_date IS NULL) issued_books,
      (SELECT COUNT(*) FROM issues WHERE return_date IS NULL AND due_date < CURDATE()) overdue_books,
      (SELECT COALESCE(SUM(amount),0) FROM fines WHERE status='Paid') fines_collected""")[0]
    base = """SELECT b.title, s.name, i.issue_date, i.return_date FROM issues i
              JOIN books b ON b.book_id=i.book_id JOIN students s ON s.student_id=i.student_id"""
    return jsonify(stats=stats,
                   recent_issues=run(base + " ORDER BY i.issue_id DESC LIMIT 5"),
                   recent_returns=run(base + " WHERE i.return_date IS NOT NULL ORDER BY i.return_date DESC LIMIT 5"))


# ---------------- Books ----------------
BOOK_F = ['isbn', 'title', 'author', 'publisher', 'category', 'publication_year', 'total_copies']

@app.route('/api/books')
def books():
    return jsonify(run("""SELECT * FROM books WHERE (title LIKE %s OR author LIKE %s OR isbn LIKE %s OR category LIKE %s)
                          AND (%s='' OR category=%s) ORDER BY book_id DESC""",
                       (like(),) * 4 + (request.args.get('category', ''),) * 2))

@app.route('/api/categories')
def categories():
    return jsonify([r['category'] for r in run("SELECT DISTINCT category FROM books ORDER BY category")])

@app.route('/api/books', methods=['POST'])
def add_book():
    d = request.json
    run("""INSERT INTO books (isbn,title,author,publisher,category,publication_year,total_copies,available_copies)
           VALUES (%s,%s,%s,%s,%s,%s,%s,%s)""",
        [d[k] or None for k in BOOK_F] + [d['total_copies']], write=True)
    return jsonify(message='Book added successfully')

@app.route('/api/books/<int:id>', methods=['PUT'])
def edit_book(id):
    d = request.json
    # available copies adjust automatically when total copies change
    run("""UPDATE books SET isbn=%s,title=%s,author=%s,publisher=%s,category=%s,publication_year=%s,
           available_copies=available_copies+(%s-total_copies), total_copies=%s WHERE book_id=%s""",
        [d[k] or None for k in BOOK_F[:6]] + [d['total_copies'], d['total_copies'], id], write=True)
    return jsonify(message='Book updated successfully')

@app.route('/api/books/<int:id>', methods=['DELETE'])
def del_book(id):
    run("DELETE FROM books WHERE book_id=%s", (id,), write=True)
    return jsonify(message='Book deleted')


# ---------------- Students ----------------
STU_F = ['name', 'usn', 'department', 'email', 'phone', 'address']

@app.route('/api/students')
def students():
    return jsonify(run("""SELECT * FROM students WHERE name LIKE %s OR usn LIKE %s OR department LIKE %s
                          OR email LIKE %s ORDER BY student_id DESC""", (like(),) * 4))

@app.route('/api/students', methods=['POST'])
def add_student():
    d = request.json
    run("INSERT INTO students (name,usn,department,email,phone,address) VALUES (%s,%s,%s,%s,%s,%s)",
        [d[k] or None for k in STU_F], write=True)
    return jsonify(message='Student added successfully')

@app.route('/api/students/<int:id>', methods=['PUT'])
def edit_student(id):
    d = request.json
    run("UPDATE students SET name=%s,usn=%s,department=%s,email=%s,phone=%s,address=%s WHERE student_id=%s",
        [d[k] or None for k in STU_F] + [id], write=True)
    return jsonify(message='Student updated successfully')

@app.route('/api/students/<int:id>', methods=['DELETE'])
def del_student(id):
    run("DELETE FROM students WHERE student_id=%s", (id,), write=True)
    return jsonify(message='Student deleted')


# ---------------- Issue / Return ----------------
ISSUE_SQL = """SELECT i.issue_id, b.title, s.name, s.usn, i.issue_date, i.due_date, i.return_date,
      f.amount AS fine,
      CASE WHEN i.return_date IS NOT NULL THEN 'Returned'
           WHEN i.due_date < CURDATE() THEN 'Overdue' ELSE 'Issued' END AS status
    FROM issues i JOIN books b ON b.book_id=i.book_id JOIN students s ON s.student_id=i.student_id
    LEFT JOIN fines f ON f.issue_id=i.issue_id
    WHERE (b.title LIKE %s OR s.name LIKE %s OR s.usn LIKE %s) {extra}
    HAVING (%s='' OR status=%s) ORDER BY i.issue_id DESC"""

@app.route('/api/issues')
def issues():
    st = request.args.get('status', '')
    return jsonify(run(ISSUE_SQL.format(extra=''), (like(),) * 3 + (st, st)))

@app.route('/api/returns')
def returns():
    return jsonify(run(ISSUE_SQL.format(extra='AND i.return_date IS NOT NULL'), (like(),) * 3 + ('', '')))

@app.route('/api/issues', methods=['POST'])
def issue_book():
    d = request.json
    con = mysql.connector.connect(**DB); cur = con.cursor(dictionary=True)
    try:
        cur.execute("SELECT available_copies FROM books WHERE book_id=%s FOR UPDATE", (d['book_id'],))
        book = cur.fetchone()
        cur.execute("SELECT student_id FROM students WHERE student_id=%s", (d['student_id'],))
        stu = cur.fetchone()
        if not book: return jsonify(error='Invalid book.'), 400
        if not stu: return jsonify(error='Invalid student.'), 400
        if book['available_copies'] < 1: return jsonify(error='No copies available for this book.'), 400
        cur.execute("SELECT 1 FROM issues WHERE book_id=%s AND student_id=%s AND return_date IS NULL",
                    (d['book_id'], d['student_id']))
        if cur.fetchone(): return jsonify(error='Student already has this book.'), 400
        today = date.today()
        cur.execute("INSERT INTO issues (book_id,student_id,issue_date,due_date) VALUES (%s,%s,%s,%s)",
                    (d['book_id'], d['student_id'], today, today + timedelta(days=LOAN_DAYS)))
        cur.execute("UPDATE books SET available_copies=available_copies-1 WHERE book_id=%s", (d['book_id'],))
        con.commit()
        return jsonify(message=f'Book issued. Due in {LOAN_DAYS} days.')
    finally:
        cur.close(); con.close()

@app.route('/api/return/<int:id>', methods=['POST'])
def return_book(id):
    con = mysql.connector.connect(**DB); cur = con.cursor(dictionary=True)
    try:
        cur.execute("SELECT * FROM issues WHERE issue_id=%s AND return_date IS NULL FOR UPDATE", (id,))
        row = cur.fetchone()
        if not row: return jsonify(error='Issue record not found or already returned.'), 400
        today = date.today()
        fine = max(0, (today - row['due_date']).days) * FINE_PER_DAY
        cur.execute("UPDATE issues SET return_date=%s WHERE issue_id=%s", (today, id))
        cur.execute("UPDATE books SET available_copies=available_copies+1 WHERE book_id=%s", (row['book_id'],))
        if fine:
            cur.execute("INSERT INTO fines (issue_id,amount) VALUES (%s,%s)", (id, fine))
        con.commit()
        return jsonify(message=f'Book returned. Fine: Rs.{fine}' if fine else 'Book returned. No fine.')
    finally:
        cur.close(); con.close()


# ---------------- Fines ----------------
@app.route('/api/fines')
def fines():
    st = request.args.get('status', '')
    rows = run("""SELECT f.fine_id, s.name, s.usn, b.title, f.amount, f.status, f.paid_date
                  FROM fines f JOIN issues i ON i.issue_id=f.issue_id
                  JOIN students s ON s.student_id=i.student_id JOIN books b ON b.book_id=i.book_id
                  WHERE (%s='' OR f.status=%s) ORDER BY f.fine_id DESC""", (st, st))
    total = run("SELECT COALESCE(SUM(amount),0) t FROM fines WHERE status='Paid'")[0]['t']
    return jsonify(rows=rows, collected=total)

@app.route('/api/fines/<int:id>/pay', methods=['POST'])
def pay_fine(id):
    run("UPDATE fines SET status='Paid', paid_date=CURDATE() WHERE fine_id=%s AND status='Pending'", (id,), write=True)
    return jsonify(message='Fine payment recorded')


# ---------------- Reports ----------------
@app.route('/api/reports')
def reports():
    return jsonify(
        most_borrowed=run("""SELECT b.title, b.author, COUNT(*) AS times_borrowed FROM issues i
            JOIN books b ON b.book_id=i.book_id GROUP BY b.book_id ORDER BY times_borrowed DESC LIMIT 10"""),
        active_students=run("""SELECT s.name, s.usn, s.department, COUNT(*) AS books_borrowed FROM issues i
            JOIN students s ON s.student_id=i.student_id GROUP BY s.student_id ORDER BY books_borrowed DESC LIMIT 10"""),
        category_wise=run("""SELECT b.category, COUNT(*) AS issues FROM issues i
            JOIN books b ON b.book_id=i.book_id GROUP BY b.category ORDER BY issues DESC"""),
        overdue=run("""SELECT b.title, s.name, i.due_date, DATEDIFF(CURDATE(), i.due_date) AS days_late,
            DATEDIFF(CURDATE(), i.due_date) * %s AS fine_so_far FROM issues i
            JOIN books b ON b.book_id=i.book_id JOIN students s ON s.student_id=i.student_id
            WHERE i.return_date IS NULL AND i.due_date < CURDATE()""", (FINE_PER_DAY,)),
        never_borrowed=run("""SELECT title, author FROM books
            WHERE book_id NOT IN (SELECT book_id FROM issues)"""))


if __name__ == '__main__':
    app.run(debug=True)
