const express = require('express');
const { createHash } = require('node:crypto');
const { Pool } = require('pg');

const app = express();

const db = new Pool({ connectionTimeoutMillis: 5000 });
const port = process.env.PORT || 5500;
const notesUrl = '/api/notes';
const oneNoteUrl = notesUrl + '/:id';
const columns = "id, to_char(date, 'YYYY-MM-DD') AS date, title, description, content";

db.on('error', (error) => {
  console.error('Ошибка соединения с PostgreSQL:', error.message);
});

app.use(notesUrl, express.json({ limit: '1mb' }));
app.param('id', (_req, res, next, id) => {
  if (!/^\d+$/.test(id) || Number(id) < 1 || Number(id) > 2_147_483_647) {
    return res.status(400).json({ error: 'Некорректный идентификатор заметки' });
  }
  next();
});

app.get(notesUrl, async (_req, res) => {
  const { rows } = await db.query(`SELECT ${columns} FROM notes ORDER BY date DESC, id DESC`);
  res.json(rows);
});

app.get(oneNoteUrl, async (req, res) => {
  const { rows } = await db.query(`SELECT ${columns} FROM notes WHERE id = $1`, [req.params.id]);
  if (!rows[0]) {
    return res.status(404).json({ error: 'Заметка не найдена' });
  }
  res.json(rows[0]);
});


app.post(notesUrl, validateNote, async (req, res) => {
  const { title, description = '', content = '' } = req.body;
  const { rows } = await db.query(
    `INSERT INTO notes (title, description, content) VALUES ($1, $2, $3) RETURNING ${columns}`,
    [title, description, content]
  );
  res.location(`${notesUrl}/${rows[0].id}`).status(201).json(rows[0]);
});

app.post(`${notesUrl}/import`, validateNote, async (req, res) => {
  const { id, date, title, description = '', content = '' } = req.body;
  const noteDate = new Date(date);
  if (!Number.isSafeInteger(id) || id < 1 || typeof date !== 'string' ||
      !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(noteDate.getTime()) || noteDate.toISOString().slice(0, 10) !== date) {
    return res.status(400).json({ error: 'Некорректная дата или номер переносимой заметки' });
  }

  const importKey = createHash('sha256')
    .update(JSON.stringify([id, date, title, description, content]))
    .digest('hex');
  await db.query(
    `INSERT INTO notes (date, title, description, content, import_key)
     VALUES ($1, $2, $3, $4, $5) ON CONFLICT (import_key) DO NOTHING`,
    [date, title, description, content, importKey]
  );
  res.json({ ok: true });
});

app.patch(oneNoteUrl, validateNote, async (req, res) => {
  const { title, description, content } = req.body;
  const { rows } = await db.query(
    `UPDATE notes
     SET title = COALESCE($1, title), description = COALESCE($2, description), content = COALESCE($3, content)
     WHERE id = $4
     RETURNING ${columns}`,
    [title, description, content, req.params.id]
  );
  if (!rows[0]) {
    return res.status(404).json({ error: 'Заметка не найдена' });
  }
  res.json(rows[0]);
});

app.delete(oneNoteUrl, async (req, res) => {
  const { rowCount } = await db.query('DELETE FROM notes WHERE id = $1', [req.params.id]);
  if (rowCount === 0) {
    return res.status(404).json({ error: 'Заметка не найдена' });
  }
  res.status(204).end();
});

function validateNote(req, res, next) {
  if (!req.is('application/json')) {
    return res.status(415).json({ error: 'Ожидается тело запроса в формате JSON' });
  }
  if (!req.body || Array.isArray(req.body)) {
    return res.status(400).json({ error: 'Ожидается объект с полями заметки' });
  }

  const { title, description, content } = req.body;
  if (req.method === 'POST' || title !== undefined) {
    const cleanTitle = typeof title === 'string' ? title.trim() : '';
    if (!cleanTitle || cleanTitle.length > 40 || cleanTitle.includes('\0')) {
      return res.status(400).json({ error: 'Заголовок должен содержать от 1 до 40 символов' });
    }
    req.body.title = cleanTitle;
  }
  for (const text of [description, content]) {
    if (text !== undefined && (typeof text !== 'string' || text.includes('\0'))) {
      return res.status(400).json({ error: 'Описание и содержимое должны быть строками' });
    }
  }
  if (title === undefined && description === undefined && content === undefined) {
    return res.status(400).json({ error: 'Укажите хотя бы одно поле заметки' });
  }
  next();
}

app.use(notesUrl, (error, _req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.status === 400) return res.status(400).json({ error: 'Некорректный JSON' });
  if (error.status === 413) return res.status(413).json({ error: 'Слишком большой запрос' });
  if (error.status === 415) return res.status(415).json({ error: 'Неподдерживаемый формат запроса' });

  console.error('Ошибка API заметок:', error.message);
  res.status(500).json({ error: 'Не удалось выполнить запрос к базе данных' });
});


app.get('/', (_req, res) => res.sendFile('main_html1.html', { root: __dirname }));
for (const file of ['main_html1.html', 'main_css1.css', 'main_json1.js']) {
  app.get('/' + file, (_req, res) => res.sendFile(file, { root: __dirname }));
}

app.listen(Number(port), '127.0.0.1', () => {
  console.log(`Сервер запущен: http://127.0.0.1:${port}`);
});
