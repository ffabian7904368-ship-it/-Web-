import { Editor } from 'https://esm.sh/@tiptap/core@2.27.3';
import StarterKit from 'https://esm.sh/@tiptap/starter-kit@2.27.3';
import Placeholder from 'https://esm.sh/@tiptap/extension-placeholder@2.27.3';
import Underline from 'https://esm.sh/@tiptap/extension-underline@2.27.3';

const days = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
let notes = [];
let activeNote = null;
let editor = null;
let savingText = false;
const storageKey = 'notesApp.localNotes';
let localMode = new URLSearchParams(location.search).get('local') === '1';

const navbarElement = document.getElementById('navbar');
const searchInput = document.getElementById('notes-search');
const searchEmpty = document.getElementById('search-empty');
const notesStatus = document.getElementById('notes-status');
const storageStatus = document.getElementById('storage-status');
const storageLink = document.getElementById('storage-link');

const addButton = document.getElementById('add-button');
const modal = document.getElementById('modal');
const modalTitle = document.getElementById('modal-title');
const modalText = document.getElementById('modal-text');
const modalError = document.getElementById('modal-error');
const createNoteButton = document.getElementById('create-note-button');
const cancelButton = document.getElementById('cancel-button');

const noteContent = document.getElementById('note-content');
const formatToolbar = document.getElementById('format-toolbar');
const formatButtons = formatToolbar.querySelectorAll('button[data-format]');
const saveTextButton = document.getElementById('save-text-button');
const saveTextStatus = document.getElementById('save-text-status');


function readLocalNotes() {
  const data = localStorage.getItem(storageKey);
  if (data === null) return [];

  const savedNotes = JSON.parse(data);
  if (!Array.isArray(savedNotes)) throw new Error('Неверный формат заметок');
  for (const note of savedNotes) {
    if (!note || typeof note.id !== 'number' || typeof note.date !== 'string' ||
        typeof note.title !== 'string' || typeof note.description !== 'string' ||
        typeof note.content !== 'string') {
      throw new Error('Повреждённая заметка');
    }
  }
  return savedNotes;
}


function saveLocalNote(note, isNew) {
  try {
    const savedNotes = readLocalNotes();
    if (isNew) {
      savedNotes.unshift(note);
    } else {
      const savedNote = savedNotes.find(item => item.id === note.id);
      if (!savedNote) throw new Error('Заметка не найдена');
      savedNote.content = note.content;
    }
    localStorage.setItem(storageKey, JSON.stringify(savedNotes));
  } catch (error) {
    console.error(error);
    throw new Error('Не удалось сохранить заметку в браузере');
  }
}

function createLocalNote(title, description) {
  const today = new Date();
  const month = String(today.getMonth() + 1).padStart(2, '0');
  const day = String(today.getDate()).padStart(2, '0');
  const date = today.getFullYear() + '-' + month + '-' + day;
  const note = { id: today.getTime(), date, title, description, content: '' };
  saveLocalNote(note, true);
  return note;
}

async function requestNotes(path = '', method = 'GET', data) {
  const options = { method };
  if (data !== undefined) {
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify(data);
  }

  const response = await fetch('/api/notes' + path, options);
  if (!response.ok) {
    if (response.headers.get('Content-Type')?.includes('application/json')) {
      const result = await response.json();
      throw new Error(result.error);
    }
    throw new Error('Запрос завершился с ошибкой ' + response.status);
  }
  return response.json();
}

async function loadNotes() {
  if (!localMode) {
    try {
      const result = await requestNotes();
      if (!Array.isArray(result)) throw new Error('Ожидался список заметок');
      notes = result;
      storageStatus.textContent = 'PostgreSQL';
    } catch (error) {
      console.warn('Что-то пошло не так', error);
      localMode = true;
      storageStatus.textContent = 'Что-то пошло не так. ';
    }
  }

  if (localMode) {
    storageStatus.textContent += 'Заметки только в этом браузере';
    storageLink.href = location.pathname;
    storageLink.textContent = 'К серверу ↗';
    try {
      notes = readLocalNotes();
    } catch (error) {
      console.error(error);
      notesStatus.textContent = 'Не удалось прочитать заметки из хранилища браузера';
      return;
    }
  }

  activeNote = notes[0] || null;
  renderNotes();
  showActiveNote();
  notesStatus.textContent = 'Заметок пока нет';
  notesStatus.hidden = notes.length > 0;
  addButton.disabled = false;
}

function createTextBlock(className, text) {
  const block = document.createElement('div');
  block.className = className;
  block.textContent = text;
  return block;
}

function createNoteCard(note) {
  const card = document.createElement('div');
  card.className = 'note';
  if (note === activeNote) {
    card.classList.add('note--active');
  }

  const noteDate = new Date(note.date + 'T00:00:00');
  const dateBlock = createTextBlock('note__date', '');
  dateBlock.appendChild(createTextBlock('note__date-number', noteDate.getDate()));
  dateBlock.appendChild(createTextBlock('note__date-day', days[noteDate.getDay()]));
  dateBlock.appendChild(createTextBlock('note__date-full', note.date));

  const summary = createTextBlock('note__summary', '');
  summary.appendChild(createTextBlock('note__title', note.title));
  summary.appendChild(createTextBlock('note__description', note.description.slice(0, 50)));

  card.appendChild(dateBlock);
  card.appendChild(summary);
  card.addEventListener('click', function () {
    if (note === activeNote) {
      return;
    }
    activeNote = note;
    renderNotes();
    showActiveNote();
  });

  return card;
}

function renderNotes() {
  const query = searchInput.value.trim().toLowerCase();
  navbarElement.innerHTML = '';

  for (const note of notes) {
    if (query === '' || matchesSearch(note, query)) {
      navbarElement.appendChild(createNoteCard(note));
    }
  }

  searchEmpty.hidden = !query || navbarElement.childElementCount > 0;
}

function getNoteText(content) {
  const template = document.createElement('template');
  template.innerHTML = content;
  for (const block of template.content.querySelectorAll('p, h1, h2, h3, h4, h5, h6, li, pre, br')) {
    block.after('\n');
  }
  return template.content.textContent.trim();
}

function matchesSearch(note, query) {
  const body = getNoteText(note.content).replace(/\n+/g, ' ');
  const fields = [note.title, note.description, body];
  for (const text of fields) {
    if (text.toLowerCase().includes(query)) return true;
  }
  return false;
}

function showActiveNote() {
  saveTextStatus.textContent = '';
  saveTextButton.disabled = activeNote === null || savingText;
  if (editor !== null) {
    editor.destroy();
    editor = null;
  }
  if (activeNote === null) {
    updateFormatButtons(null);
    return;
  }

  const note = activeNote;
  editor = new Editor({
    element: noteContent,
    extensions: [StarterKit, Underline, Placeholder.configure({ placeholder: 'Начните писать заметку…' })],
    content: note.content,
    editorProps: {
      attributes: {
        role: 'textbox',
        'aria-label': 'Текст заметки',
        'aria-multiline': 'true'
      }
    },
    onTransaction: function (event) {
      updateFormatButtons(event.editor);
    },
    onUpdate: function (event) {
      note.content = event.editor.getHTML();
      if (!savingText) saveTextStatus.textContent = '';
      if (searchInput.value.trim()) {
        renderNotes();
      }
    }
  });
  updateFormatButtons(editor);
}

function updateFormatButtons(currentEditor) {
  for (const button of formatButtons) {
    button.disabled = currentEditor === null;
    let pressed = false;
    if (currentEditor !== null) {
      const format = button.dataset.format;
      if (format === 'heading') {
        pressed = currentEditor.isActive('heading', { level: 2 });
      } else {
        pressed = currentEditor.isActive(format);
      }
    }
    button.setAttribute('aria-pressed', String(pressed));
  }
}

function applyFormat(event) {
  const button = event.target.closest('button[data-format]');
  if (!button || editor === null) return;

  const format = button.dataset.format;
  const command = editor.chain().focus();
  if (format === 'bold') command.toggleBold().run();
  if (format === 'italic') command.toggleItalic().run();
  if (format === 'underline') command.toggleUnderline().run();
  if (format === 'strike') command.toggleStrike().run();
  if (format === 'heading') command.toggleHeading({ level: 2 }).run();
  if (format === 'bulletList') command.toggleBulletList().run();
  if (format === 'orderedList') command.toggleOrderedList().run();
}

function openModal() {
  modalTitle.value = '';
  modalText.value = '';
  modalError.hidden = true;
  modal.classList.add('modal--open');
  modalTitle.focus();
}

function closeModal() {
  if (createNoteButton.disabled) return;
  modal.classList.remove('modal--open');
}

async function createNote() {
  const title = modalTitle.value.trim();
  const description = modalText.value.trim();
  if (title === '') {
    modalTitle.focus();
    return;
  }

  modalError.hidden = true;
  createNoteButton.disabled = true;
  let newNote;
  try {
    if (localMode) {
      newNote = createLocalNote(title, description);
    } else {
      newNote = await requestNotes('', 'POST', { title, description });
    }
  } catch (error) {
    modalError.textContent = error.message;
    modalError.hidden = false;
    return;
  } finally {
    createNoteButton.disabled = false;
  }
  notes.unshift(newNote);
  notesStatus.hidden = true;
  activeNote = newNote;
  searchInput.value = '';
  renderNotes();
  showActiveNote();
  closeModal();
}

async function saveNoteText() {
  if (activeNote === null || savingText) return;

  const note = activeNote;
  const content = note.content;
  savingText = true;
  saveTextButton.disabled = true;
  saveTextStatus.textContent = 'Сохранение…';

  try {
    if (localMode) {
      saveLocalNote(note, false);
    } else {
      await requestNotes('/' + note.id, 'PATCH', { content });
    }
    if (activeNote === note) {
      saveTextStatus.textContent = note.content === content
        ? 'Текст сохранён'
        : 'Сохранена предыдущая версия';
    }
  } catch (error) {
    if (activeNote === note) saveTextStatus.textContent = error.message;
  } finally {
    savingText = false;
    saveTextButton.disabled = activeNote === null;
  }
}

searchInput.addEventListener('input', renderNotes);
addButton.addEventListener('click', openModal);
createNoteButton.addEventListener('click', createNote);
cancelButton.addEventListener('click', closeModal);
saveTextButton.addEventListener('click', saveNoteText);

formatToolbar.addEventListener('mousedown', function (event) {
  if (event.button === 0 && event.target.closest('button[data-format]')) {
    event.preventDefault();
  }
});
formatToolbar.addEventListener('click', applyFormat);

modal.addEventListener('click', function (event) {
  if (event.target === modal) {
    closeModal();
  }
});

loadNotes();
