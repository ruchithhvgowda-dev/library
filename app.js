const $ = s => document.querySelector(s);
const esc = v => v == null ? '' : String(v).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const api = async (url, method = 'GET', body) => {
  const r = await fetch(url, {method, headers: {'Content-Type': 'application/json'}, body: body && JSON.stringify(body)});
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || 'Something went wrong');
  return d;
};
function toast(msg, ok = true) {
  const t = $('#toast'); t.textContent = msg; t.style.background = ok ? '#16a34a' : '#dc2626';
  t.style.display = 'block'; setTimeout(() => t.style.display = 'none', 3000);
}
const act = async (fn) => { try { const d = await fn(); if (d && d.message) toast(d.message); return true; } catch (e) { toast(e.message, false); return false; } };
const tag = s => `<span class="tag ${s}">${s}</span>`;
function table(cols, rows, actions) {
  if (!rows.length) return '<p>No records found.</p>';
  return `<table><tr>${cols.map(c => `<th>${c[1]}</th>`).join('')}${actions ? '<th>Actions</th>' : ''}</tr>` +
    rows.map(r => `<tr>${cols.map(c => `<td>${c[2] ? c[2](r[c[0]], r) : esc(r[c[0]])}</td>`).join('')}${actions ? `<td>${actions(r)}</td>` : ''}</tr>`).join('') + '</table>';
}
const debounce = (f, ms = 300) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => f(...a), ms); }; };

// ---------- Modal form with validation ----------
// fields: [{k, l, type, req, pattern, msg, opts:[[value,label]]}]
function openForm(title, fields, data, onSave) {
  $('#mTitle').textContent = title;
  $('#mForm').innerHTML = fields.map(f => `<label>${f.l}${f.req ? ' *' : ''}</label>` +
    (f.opts ? `<select name="${f.k}">${f.opts.map(o => `<option value="${o[0]}">${esc(o[1])}</option>`).join('')}</select>`
      : f.type === 'textarea' ? `<textarea name="${f.k}" rows="2"></textarea>`
      : `<input name="${f.k}" type="${f.type || 'text'}" ${f.min != null ? `min="${f.min}"` : ''}>`) +
    `<div class="err" id="e_${f.k}"></div>`).join('') +
    `<div class="acts"><button type="button" class="b-grey" onclick="closeForm()">Cancel</button><button>Save</button></div>`;
  fields.forEach(f => $(`[name=${f.k}]`).value = data && data[f.k] != null ? data[f.k] : '');
  $('#mForm').onsubmit = async e => {
    e.preventDefault(); let ok = true; const out = {};
    fields.forEach(f => {
      const el = $(`[name=${f.k}]`), v = el.value.trim(); out[f.k] = v; let m = '';
      if (f.req && !v) m = f.l + ' is required';
      else if (v && f.pattern && !new RegExp(f.pattern).test(v)) m = f.msg;
      else if (v && f.type === 'number' && f.min != null && +v < f.min) m = `Minimum value is ${f.min}`;
      $('#e_' + f.k).textContent = m; el.classList.toggle('bad', !!m); if (m) ok = false;
    });
    if (ok && await act(() => onSave(out))) { closeForm(); show(current); }
  };
  $('#modal').style.display = 'flex';
}
const closeForm = () => $('#modal').style.display = 'none';

// ---------- Field definitions ----------
const bookFields = [
  {k: 'isbn', l: 'ISBN', req: 1, pattern: '^[0-9-]{10,17}$', msg: 'ISBN must be 10-17 digits'},
  {k: 'title', l: 'Title', req: 1}, {k: 'author', l: 'Author', req: 1}, {k: 'publisher', l: 'Publisher'},
  {k: 'category', l: 'Category', req: 1},
  {k: 'publication_year', l: 'Publication Year', type: 'number', min: 1500},
  {k: 'total_copies', l: 'Total Copies', type: 'number', req: 1, min: 1}];
const stuFields = [
  {k: 'name', l: 'Name', req: 1}, {k: 'usn', l: 'USN', req: 1, pattern: '^[A-Za-z0-9]{8,15}$', msg: 'USN must be 8-15 letters/digits'},
  {k: 'department', l: 'Department', req: 1},
  {k: 'email', l: 'Email', req: 1, type: 'email', pattern: '^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$', msg: 'Enter a valid email'},
  {k: 'phone', l: 'Phone', pattern: '^[0-9]{10}$', msg: 'Phone must be 10 digits'},
  {k: 'address', l: 'Address', type: 'textarea'}];

// ---------- Pages ----------
const pages = {
  async dashboard() {
    const d = await api('/api/dashboard'), s = d.stats;
    const c = (l, v) => `<div class="card">${l}<b>${v}</b></div>`;
    const mini = (rows, key) => table([['title', 'Book'], ['name', 'Student'], [key, 'Date']], rows);
    return `<h1>Dashboard</h1><div class="cards">${c('Total Books', s.total_books)}${c('Total Students', s.total_students)}
      ${c('Available Books', s.available_books)}${c('Issued Books', s.issued_books)}${c('Overdue Books', s.overdue_books)}
      ${c('Fines Collected', '₹' + s.fines_collected)}</div>
      <div class="grid2"><div class="panel"><h3>Recent Issues</h3>${mini(d.recent_issues, 'issue_date')}</div>
      <div class="panel"><h3>Recent Returns</h3>${mini(d.recent_returns, 'return_date')}</div></div>`;
  },
  async books() {
    const q = $('#q') ? $('#q').value : '', cat = $('#cat') ? $('#cat').value : '';
    const [rows, cats] = await Promise.all([api(`/api/books?q=${encodeURIComponent(q)}&category=${encodeURIComponent(cat)}`), api('/api/categories')]);
    window.bookRows = rows;
    return `<h1>Book Management</h1><div class="panel"><div class="bar">
      <input id="q" placeholder="Search title, author, ISBN, category..." value="${esc(q)}">
      <select id="cat"><option value="">All Categories</option>${cats.map(c => `<option ${c === cat ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
      <button onclick="addBook()">+ Add Book</button></div>` +
      table([['book_id', 'ID'], ['isbn', 'ISBN'], ['title', 'Title'], ['author', 'Author'], ['publisher', 'Publisher'], ['category', 'Category'],
        ['publication_year', 'Year'], ['total_copies', 'Total'], ['available_copies', 'Available']], rows,
        r => `<button onclick="viewRow('books',${r.book_id})">View</button><button class="b-green" onclick="editBook(${r.book_id})">Edit</button><button class="b-red" onclick="del('books',${r.book_id})">Delete</button>`) + '</div>';
  },
  async students() {
    const q = $('#q') ? $('#q').value : '';
    const rows = await api('/api/students?q=' + encodeURIComponent(q)); window.studentRows = rows;
    return `<h1>Student Management</h1><div class="panel"><div class="bar">
      <input id="q" placeholder="Search name, USN, department, email..." value="${esc(q)}"><button onclick="addStudent()">+ Add Student</button></div>` +
      table([['student_id', 'ID'], ['name', 'Name'], ['usn', 'USN'], ['department', 'Dept'], ['email', 'Email'], ['phone', 'Phone'], ['address', 'Address']], rows,
        r => `<button onclick="viewRow('students',${r.student_id})">View</button><button class="b-green" onclick="editStudent(${r.student_id})">Edit</button><button class="b-red" onclick="del('students',${r.student_id})">Delete</button>`) + '</div>';
  },
  async issues() {
    const q = $('#q') ? $('#q').value : '', st = $('#st') ? $('#st').value : '';
    const rows = await api(`/api/issues?q=${encodeURIComponent(q)}&status=${st}`);
    return `<h1>Book Issue</h1><div class="panel"><div class="bar"><input id="q" placeholder="Search book, student, USN..." value="${esc(q)}">
      <select id="st">${['', 'Issued', 'Overdue', 'Returned'].map(s => `<option value="${s}" ${s === st ? 'selected' : ''}>${s || 'All Status'}</option>`).join('')}</select>
      <button onclick="issueBook()">+ Issue Book</button></div>` +
      table([['issue_id', 'ID'], ['title', 'Book'], ['name', 'Student'], ['usn', 'USN'], ['issue_date', 'Issue Date'], ['due_date', 'Due Date'], ['status', 'Status', tag]], rows,
        r => r.status === 'Returned' ? '' : `<button class="b-green" onclick="returnBook(${r.issue_id})">Return</button>`) + '</div>';
  },
  async returns() {
    const q = $('#q') ? $('#q').value : '';
    const rows = await api('/api/returns?q=' + encodeURIComponent(q));
    return `<h1>Return History</h1><div class="panel"><div class="bar"><input id="q" placeholder="Search returns..." value="${esc(q)}"></div>
      <p>To return a book, open <b>Issue Books</b> and click <b>Return</b> on the record.</p>` +
      table([['issue_id', 'ID'], ['title', 'Book'], ['name', 'Student'], ['issue_date', 'Issued'], ['due_date', 'Due'], ['return_date', 'Returned'],
        ['fine', 'Fine', v => v ? '₹' + v : '—']], rows) + '</div>';
  },
  async fines() {
    const st = $('#st') ? $('#st').value : '';
    const d = await api('/api/fines?status=' + st);
    return `<h1>Fine Management</h1><div class="cards"><div class="card">Total Collected<b>₹${d.collected}</b></div></div><div class="panel"><div class="bar">
      <select id="st">${['', 'Pending', 'Paid'].map(s => `<option value="${s}" ${s === st ? 'selected' : ''}>${s || 'All Fines'}</option>`).join('')}</select></div>` +
      table([['fine_id', 'ID'], ['name', 'Student'], ['usn', 'USN'], ['title', 'Book'], ['amount', 'Amount', v => '₹' + v], ['status', 'Status', tag], ['paid_date', 'Paid On']], d.rows,
        r => r.status === 'Pending' ? `<button class="b-green" onclick="payFine(${r.fine_id})">Record Payment</button>` : '') + '</div>';
  },
  async reports() {
    const d = await api('/api/reports'), p = (t, h) => `<div class="panel"><h3>${t}</h3>${h}</div>`;
    return `<h1>Reports</h1><div class="grid2">` +
      p('Most Borrowed Books', table([['title', 'Title'], ['author', 'Author'], ['times_borrowed', 'Times']], d.most_borrowed)) +
      p('Most Active Students', table([['name', 'Name'], ['usn', 'USN'], ['department', 'Dept'], ['books_borrowed', 'Books']], d.active_students)) +
      p('Category-wise Issues', table([['category', 'Category'], ['issues', 'Issues']], d.category_wise)) +
      p('Overdue Books', table([['title', 'Book'], ['name', 'Student'], ['due_date', 'Due'], ['days_late', 'Days Late'], ['fine_so_far', 'Fine ₹']], d.overdue)) +
      p('Never Borrowed Books', table([['title', 'Title'], ['author', 'Author']], d.never_borrowed)) + '</div>';
  }
};

// ---------- Actions ----------
const addBook = () => openForm('Add Book', bookFields, null, d => api('/api/books', 'POST', d));
const editBook = id => openForm('Edit Book', bookFields, bookRows.find(b => b.book_id === id), d => api('/api/books/' + id, 'PUT', d));
const addStudent = () => openForm('Add Student', stuFields, null, d => api('/api/students', 'POST', d));
const editStudent = id => openForm('Edit Student', stuFields, studentRows.find(s => s.student_id === id), d => api('/api/students/' + id, 'PUT', d));
function viewRow(kind, id) {
  const r = kind === 'books' ? bookRows.find(b => b.book_id === id) : studentRows.find(s => s.student_id === id);
  alert(Object.entries(r).map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v ?? '-'}`).join('\n'));
}
async function del(kind, id) {
  if (confirm('Delete this record?') && await act(() => api(`/api/${kind}/${id}`, 'DELETE'))) show(current);
}
async function issueBook() {
  const [b, s] = await Promise.all([api('/api/books'), api('/api/students')]);
  openForm('Issue Book', [
    {k: 'book_id', l: 'Book', req: 1, opts: [['', '-- Select book --'], ...b.map(x => [x.book_id, `${x.title} (${x.available_copies} available)`])]},
    {k: 'student_id', l: 'Student', req: 1, opts: [['', '-- Select student --'], ...s.map(x => [x.student_id, `${x.name} (${x.usn})`])]}],
    null, d => api('/api/issues', 'POST', d));
}
async function returnBook(id) { if (confirm('Mark this book as returned?') && await act(() => api('/api/return/' + id, 'POST'))) show(current); }
async function payFine(id) { if (await act(() => api(`/api/fines/${id}/pay`, 'POST'))) show(current); }

// ---------- Navigation ----------
let current = 'dashboard';
async function show(page) {
  current = page;
  document.querySelectorAll('#sidebar a').forEach(a => a.classList.toggle('active', a.dataset.page === page));
  $('#sidebar').classList.remove('open');
  try {
    const keep = document.activeElement && document.activeElement.id;
    $('#view').innerHTML = await pages[page]();
    if (keep === 'q') { const q = $('#q'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
  } catch (e) { $('#view').innerHTML = `<div class="panel"><h3>Error</h3><p>${esc(e.message)}</p><p>Check MySQL is running and the password in app.py is correct.</p></div>`; }
}
document.querySelectorAll('#sidebar a').forEach(a => a.onclick = () => show(a.dataset.page));
$('#menuBtn').onclick = () => $('#sidebar').classList.toggle('open');
const refresh = debounce(() => show(current));
$('#view').addEventListener('input', e => { if (e.target.id === 'q') refresh(); });
$('#view').addEventListener('change', e => { if (e.target.id === 'cat' || e.target.id === 'st') show(current); });
show('dashboard');
