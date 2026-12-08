const express = require('express');
const pg = require('pg');

const app = express();
const port = Number(process.env.PORT || 5500);
const notesUrl = '/api/notes';
const oneNoteUrl = notesUrl + '/:id';
const columns = "id, to_char(date, 'YYYY-MM-DD') AS date, title, description, content";

const db = new pg.Pool({ connectionTimeoutMillis: 5000 });
db.on('error', (error) => {
  console.error('Ошибка соединения с PostgreSQL:', error.message);
});

app.use(notesUrl, express.json({ limit: '1mb' }));

app.param('id', (_req, res, next, id) => {
  const number = Number(id);
  if (!/^\d+$/.test(id) || number < 1 || number > 2_147_483_647) {
    return res.status(400).json({ error: 'Некорректный идентификатор заметки' });
  }
  next();
});

function validateNote(req, res, next) {
  if (!req.is('application/json')) {
    return res.status(415).json({ error: 'Ожидается тело запроса в формате JSON' });
  }
  if (!req.body || Array.isArray(req.body)) {
    return res.status(400).json({ error: 'Ожидается объект с полями заметки' });
  }

  const note = req.body;
  if (req.method === 'POST' || note.title !== undefined) {
    let title = '';
    if (typeof note.title === 'string') {
      title = note.title.trim();
    }
    if (!title || title.length > 40 || title.includes('\0')) {
      return res.status(400).json({ error: 'Заголовок должен содержать от 1 до 40 символов' });
    }
    note.title = title;
  }

  const textFields = [note.description, note.content];
  for (const text of textFields) {
    if (text !== undefined && (typeof text !== 'string' || text.includes('\0'))) {
      return res.status(400).json({ error: 'Описание и содержимое должны быть строками' });
    }
  }
  if (note.title === undefined && note.description === undefined && note.content === undefined) {
    return res.status(400).json({ error: 'Укажите хотя бы одно поле заметки' });
  }
  next();
}

app.get(notesUrl, async (_req, res) => {
  const result = await db.query(`SELECT ${columns} FROM notes ORDER BY date DESC, id DESC`);
  res.json(result.rows);
});

app.get(oneNoteUrl, async (req, res) => {
  const result = await db.query(`SELECT ${columns} FROM notes WHERE id = $1`, [req.params.id]);
  const note = result.rows[0];
  if (!note) {
    return res.status(404).json({ error: 'Заметка не найдена' });
  }
  res.json(note);
});

app.post(notesUrl, validateNote, async (req, res) => {
  const title = req.body.title;
  const description = req.body.description || '';
  const content = req.body.content || '';

  const result = await db.query(
    `INSERT INTO notes (title, description, content) VALUES ($1, $2, $3) RETURNING ${columns}`,
    [title, description, content]
  );
  const newNote = result.rows[0];
  res.location(notesUrl + '/' + newNote.id);
  res.status(201).json(newNote);
});

app.patch(oneNoteUrl, validateNote, async (req, res) => {
  const note = req.body;
  const values = [note.title, note.description, note.content, req.params.id];
  const result = await db.query(
    `UPDATE notes
     SET title = COALESCE($1, title),
         description = COALESCE($2, description),
         content = COALESCE($3, content)
     WHERE id = $4
     RETURNING ${columns}`,
    values
  );
  const updatedNote = result.rows[0];
  if (!updatedNote) {
    return res.status(404).json({ error: 'Заметка не найдена' });
  }
  res.json(updatedNote);
});

app.delete(oneNoteUrl, async (req, res) => {
  const result = await db.query('DELETE FROM notes WHERE id = $1', [req.params.id]);
  if (result.rowCount === 0) {
    return res.status(404).json({ error: 'Заметка не найдена' });
  }
  res.status(204).end();
});

app.use(notesUrl, (error, _req, res, next) => {
  if (res.headersSent) {
    return next(error);
  }
  if (error.status === 400) {
    return res.status(400).json({ error: 'Некорректный JSON' });
  }
  if (error.status === 413) {
    return res.status(413).json({ error: 'Слишком большой запрос' });
  }
  if (error.status === 415) {
    return res.status(415).json({ error: 'Неподдерживаемый формат запроса' });
  }

  console.error('Ошибка API заметок:', error.message);
  res.status(500).json({ error: 'Не удалось выполнить запрос к базе данных' });
});



app.get('/', (_req, res) => res.sendFile('main_html1.html', { root: __dirname }));
for (const file of ['main_html1.html', 'main_css1.css', 'main_json1.js']) {
  app.get('/' + file, (_req, res) => res.sendFile(file, { root: __dirname }));
}

app.listen(port, '127.0.0.1', () => {
  console.log(`Сервер запущен: http://127.0.0.1:${port}`);
});
