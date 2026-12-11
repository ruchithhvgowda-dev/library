-- Library Management System: run this file in MySQL Workbench
DROP DATABASE IF EXISTS library_db;
CREATE DATABASE library_db;
USE library_db;

CREATE TABLE books (
  book_id INT AUTO_INCREMENT PRIMARY KEY,
  isbn VARCHAR(20) NOT NULL UNIQUE,
  title VARCHAR(150) NOT NULL,
  author VARCHAR(100) NOT NULL,
  publisher VARCHAR(100),
  category VARCHAR(50) NOT NULL,
  publication_year INT,
  total_copies INT NOT NULL CHECK (total_copies >= 1),
  available_copies INT NOT NULL CHECK (available_copies >= 0),
  CHECK (available_copies <= total_copies)
);

CREATE TABLE students (
  student_id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  usn VARCHAR(20) NOT NULL UNIQUE,
  department VARCHAR(50) NOT NULL,
  email VARCHAR(100) NOT NULL UNIQUE,
  phone VARCHAR(15),
  address VARCHAR(200)
);

CREATE TABLE issues (
  issue_id INT AUTO_INCREMENT PRIMARY KEY,
  book_id INT NOT NULL,
  student_id INT NOT NULL,
  issue_date DATE NOT NULL,
  due_date DATE NOT NULL,
  return_date DATE NULL,
  FOREIGN KEY (book_id) REFERENCES books(book_id),
  FOREIGN KEY (student_id) REFERENCES students(student_id)
);

CREATE TABLE fines (
  fine_id INT AUTO_INCREMENT PRIMARY KEY,
  issue_id INT NOT NULL UNIQUE,
  amount DECIMAL(8,2) NOT NULL,
  status ENUM('Pending','Paid') NOT NULL DEFAULT 'Pending',
  paid_date DATE NULL,
  FOREIGN KEY (issue_id) REFERENCES issues(issue_id)
);

-- VIEW: currently issued (not yet returned) books
CREATE VIEW current_issues AS
SELECT i.issue_id, b.title, s.name, s.usn, i.issue_date, i.due_date
FROM issues i JOIN books b ON b.book_id=i.book_id JOIN students s ON s.student_id=i.student_id
WHERE i.return_date IS NULL;

INSERT INTO books (isbn,title,author,publisher,category,publication_year,total_copies,available_copies) VALUES
('9780131103627','The C Programming Language','Kernighan & Ritchie','Prentice Hall','Programming',1988,5,5),
('9780073523323','Database System Concepts','Silberschatz','McGraw Hill','Database',2019,4,4),
('9780134685991','Effective Java','Joshua Bloch','Addison-Wesley','Programming',2018,3,3),
('9780262033848','Introduction to Algorithms','Cormen','MIT Press','Algorithms',2009,3,3),
('9780133594140','Computer Networks','Tanenbaum','Pearson','Networking',2010,2,2),
('9780132350884','Clean Code','Robert Martin','Prentice Hall','Programming',2008,2,2);

INSERT INTO students (name,usn,department,email,phone,address) VALUES
('Aarav Sharma','1XX21CS001','CSE','aarav@college.edu','9876543210','Bengaluru'),
('Diya Rao','1XX21IS014','ISE','diya@college.edu','9876500011','Mysuru'),
('Rohan Gowda','1XX21EC022','ECE','rohan@college.edu','9812345678','Mangaluru');

-- sample history (one overdue book, one returned late with fine)
INSERT INTO issues (book_id,student_id,issue_date,due_date,return_date) VALUES
(2,1,DATE_SUB(CURDATE(),INTERVAL 30 DAY),DATE_SUB(CURDATE(),INTERVAL 16 DAY),NULL),
(1,2,DATE_SUB(CURDATE(),INTERVAL 25 DAY),DATE_SUB(CURDATE(),INTERVAL 11 DAY),DATE_SUB(CURDATE(),INTERVAL 5 DAY)),
(3,3,DATE_SUB(CURDATE(),INTERVAL 5 DAY),DATE_ADD(CURDATE(),INTERVAL 9 DAY),NULL);
UPDATE books SET available_copies=available_copies-1 WHERE book_id IN (2,3);
INSERT INTO fines (issue_id,amount,status) VALUES (2,30,'Pending');
