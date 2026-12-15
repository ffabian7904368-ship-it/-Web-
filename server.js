import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const db = new pg.Pool({
  host: process.env.PGHOST || '127.0.0.1',
  user: process.env.PGUSER || 'postgres',
  database: process.env.PGDATABASE || 'notes_app',
  connectionTimeoutMillis: 5000
});

db.on('error', function (error) {
  console.error('Ошибка подключения:', error.message);
});

const port = Number(process.env.PORT || 5500);
const columns = "id, to_char(date, 'YYYY-MM-DD') AS date, title, description, content";
const files = {
  '/': { name: 'main.html', type: 'text/html' },
  '/main.html': { name: 'main.html', type: 'text/html' },
  '/style_css1.css': { name: 'style_css1.css', type: 'text/css' },
  '/logic.js': { name: 'logic.js', type: 'text/javascript' }
};

function sendJson(response, status, data) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  response.end(JSON.stringify(data));
}

async function readJson(request, response) {
  const contentType = request.headers['content-type'] || '';
  if (contentType.split(';')[0].trim().toLowerCase() !== 'application/json') {
    sendJson(response, 415, { error: 'Ожидается запрос' });
    return null;
  }

  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size <= 1024 * 1024) chunks.push(chunk);
  }
  if (size > 1024 * 1024) {
    sendJson(response, 413, { error: 'Запрос слишком большой' });
    return null;
  }

  try {
    const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (data && typeof data === 'object' && !Array.isArray(data)) return data;
  } catch {
    
  }
  sendJson(response, 400, { error: 'Некорректные данные заметки' });
  return null;
}

const server = createServer(async function (request, response) {
  const path = request.url.split('?')[0];
  const method = request.method;

  try {
    if (method === 'GET' && Object.hasOwn(files, path)) {
      const file = files[path];
      const content = await readFile(new URL(file.name, import.meta.url));
      response.writeHead(200, {
        'Content-Type': file.type + '; charset=utf-8',
        'Cache-Control': 'no-cache'
      });
      response.end(content);
      return;
    }

    if (method === 'GET' && path === '/api/notes') {
      const result = await db.query(`SELECT ${columns} FROM notes ORDER BY date DESC, id DESC`);
      return sendJson(response, 200, result.rows);
    }

    if (method === 'POST' && path === '/api/notes') {
      const note = await readJson(request, response);
      if (!note) return;

      const title = typeof note.title === 'string' ? note.title.trim() : '';
      const description = note.description === undefined ? '' : note.description;
      if (!title || title.length > 40 || title.includes('\0') ||
          typeof description !== 'string' || description.includes('\0')) {
        return sendJson(response, 400, { error: 'Проверьте заголовок и описание' });
      }

      const result = await db.query(
        `INSERT INTO notes (title, description) VALUES ($1, $2) RETURNING ${columns}`,
        [title, description]
      );
      return sendJson(response, 201, result.rows[0]);
    }

    if (method === 'PATCH' && path.startsWith('/api/notes/')) {
      const idText = path.slice('/api/notes/'.length);
      const id = Number(idText);
      if (!/^\d+$/.test(idText) || id < 1 || id > 2_147_483_647) {
        return sendJson(response, 400, { error: 'Некорректный номер заметки' });
      }
      const note = await readJson(request, response);
      if (!note) return;
      if (typeof note.content !== 'string' || note.content.includes('\0')) {
        return sendJson(response, 400, { error: 'Текст заметки должен быть строкой' });
      }

      const result = await db.query(
        `UPDATE notes SET content = $1 WHERE id = $2 RETURNING ${columns}`,
        [note.content, id]
      );
      if (result.rows.length === 0) {
        return sendJson(response, 404, { error: 'Заметка не найдена' });
      }
      return sendJson(response, 200, result.rows[0]);
    }

    sendJson(response, 404, { error: 'Адрес не найден' });
  } catch (error) {
    console.error(error.message);
    sendJson(response, 500, { error: 'Не удалось выполнить запрос' });
  }
});

server.listen(port, '127.0.0.1', function () {
  console.log('NotesApp запущен на http://127.0.0.1:' + port + '/');
});
