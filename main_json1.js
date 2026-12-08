import { Editor } from 'https://esm.sh/@tiptap/core@2.27.3';
import StarterKit from 'https://esm.sh/@tiptap/starter-kit@2.27.3';
import Underline from 'https://esm.sh/@tiptap/extension-underline@2.27.3';
import TextAlign from 'https://esm.sh/@tiptap/extension-text-align@2.27.3';
import Highlight from 'https://esm.sh/@tiptap/extension-highlight@2.27.3';
import Placeholder from 'https://esm.sh/@tiptap/extension-placeholder@2.27.3';

const days = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];

let notes = [];
let activeNote = null;
let deletingNote = null;
let editor = null;

const navbarElement = document.getElementById('navbar');
const searchInput = document.getElementById('notes-search');
const searchEmpty = document.getElementById('search-empty');
const notesStatus = document.getElementById('notes-status');


const addButton = document.getElementById('add-button');
const modal = document.getElementById('modal');
const modalTitle = document.getElementById('modal-title');
const modalText = document.getElementById('modal-text');
const modalError = document.getElementById('modal-error');
const saveButton = document.getElementById('save-button');
const cancelButton = document.getElementById('cancel-button');


const editorElement = document.getElementById('editor');
const formatToolbar = document.getElementById('format-toolbar');
const headingSelect = document.getElementById('heading-select');
const saveTextButton = document.getElementById('save-text');
const deleteNoteButton = document.getElementById('delete-note');
const noteActionStatus = document.getElementById('note-action-status');

async function requestNotes(path = '', method = 'GET', data) {
  const options = { method, cache: 'no-store' };
  if (data !== undefined) {
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify(data);
  }

  const response = await fetch('/api/notes' + path, options);
  if (!response.ok) throw new Error(`Ошибка API: ${response.status}`);
  
  if (response.status === 204) return;
  return response.json();
}

async function loadNotes() {
  try {
    notes = await requestNotes();
    activeNote = notes[0] || null;
    renderNavbar();
    openNoteInEditor();
    addButton.disabled = false;
    showStatus(notesStatus, notes.length === 0 ? 'Заметок пока нет' : '');
  } catch (error) {
    console.error(error);
    showStatus(notesStatus, 'Не удалось загрузить заметки. Обновите страницу, чтобы повторить.');
  }
}

function getNoteHTML(note) {
  const rootElement = document.createElement('div');
  rootElement.classList.add('note');
  if (note === activeNote) {
    rootElement.classList.add('note--active');
  }

  const noteDate = new Date(note.date + 'T00:00:00');

  const dateElement = document.createElement('div');
  dateElement.classList.add('note__date');

  const num = document.createElement('div');
  num.classList.add('note__date-number');
  num.textContent = noteDate.getDate();

  const day = document.createElement('div');
  day.classList.add('note__date-day');
  day.textContent = days[noteDate.getDay()];

  const fullDate = document.createElement('div');
  fullDate.classList.add('note__date-full');
  fullDate.textContent = note.date;

  dateElement.appendChild(num);
  dateElement.appendChild(day);
  dateElement.appendChild(fullDate);

  const descElement = document.createElement('div');
  descElement.classList.add('note__summary');

  const title = document.createElement('div');
  title.classList.add('note__title');
  title.textContent = note.title;

  const description = document.createElement('div');
  description.classList.add('note__description');
  description.textContent = note.description.slice(0, 50);

  descElement.appendChild(title);
  descElement.appendChild(description);

  rootElement.appendChild(dateElement);
  rootElement.appendChild(descElement);

  rootElement.addEventListener('click', () => {

    if (note === activeNote) {
      return;
    }
    activeNote = note;
    renderNavbar();
    openNoteInEditor();
  });

  return rootElement;
}

function renderNavbar() {
  const query = searchInput.value.trim().toLowerCase();
  navbarElement.innerHTML = '';

  for (const note of notes) {
    if (query && !matchesSearch(note, query)) continue;
    navbarElement.appendChild(getNoteHTML(note));
  }

  searchEmpty.hidden = !query || navbarElement.childElementCount > 0;
}

function matchesSearch(note, query) {
  const template = document.createElement('template');
  template.innerHTML = note.content;
  for (const block of template.content.querySelectorAll('p, h1, h2, h3, li, pre, br')) {
    block.after(' ');
  }

  const fields = [note.title, note.description, template.content.textContent];
  for (const text of fields) {
    if (text.toLowerCase().includes(query)) return true;
  }
  return false;
}

function openModal() {
  modalTitle.value = '';
  modalText.value = '';
  showStatus(modalError, '');
  modal.classList.add('modal--open');
  modalTitle.focus();
}

function closeModal() {
  if (saveButton.disabled) return;
  modal.classList.remove('modal--open');
}

async function saveNote() {
  const title = modalTitle.value.trim();
  const description = modalText.value.trim();
  if (title === '') {
    modalTitle.focus();
    return;
  }

  showStatus(modalError, '');
  saveButton.disabled = true;
  let newNote;
  try {
    newNote = await requestNotes('', 'POST', { title, description });
  } catch (error) {
    console.error(error);
    showStatus(modalError, 'Не удалось создать заметку. Попробуйте ещё раз.');
    return;
  } finally {
    saveButton.disabled = false;
  }

  if (notes.length === 0 && notesStatus.textContent === 'Заметок пока нет') {
    showStatus(notesStatus, '');
  }
  notes.unshift(newNote);
  activeNote = newNote;
  searchInput.value = '';
  renderNavbar();
  openNoteInEditor();
  closeModal();
}

function openNoteInEditor() {
  if (editor !== null) {
    editor.destroy();
    editor = null;
  }
  editorElement.innerHTML = '';

  const note = activeNote;
  updateNoteActions();
  if (!note) return;

  editor = new Editor({
    element: editorElement,
    extensions: [
      StarterKit,
      Underline,
      Highlight,
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Placeholder.configure({ placeholder: 'Начните писать заметку...' })
    ],
    content: note.content,

    onUpdate: (event) => {
      note.content = event.editor.getHTML();
      note.hasUnsavedText = true;
      note.message = '';
      updateNoteActions();
      if (searchInput.value.trim()) renderNavbar();
    },

    onTransaction: (event) => {
      updateToolbar(event.editor);
    }
  });

  updateToolbar(editor);
}

function updateToolbar(ed) {
  const buttons = formatToolbar.querySelectorAll('button');

  for (let button of buttons) {
    const action = button.dataset.action;
    let active = false;

    if (action === 'bold') active = ed.isActive('bold');
    if (action === 'italic') active = ed.isActive('italic');
    if (action === 'underline') active = ed.isActive('underline');
    if (action === 'strike') active = ed.isActive('strike');
    if (action === 'bulletList') active = ed.isActive('bulletList');
    if (action === 'orderedList') active = ed.isActive('orderedList');
    if (action === 'highlight') active = ed.isActive('highlight');
    if (action === 'alignLeft') active = ed.isActive({ textAlign: 'left' });
    if (action === 'alignCenter') active = ed.isActive({ textAlign: 'center' });
    if (action === 'alignRight') active = ed.isActive({ textAlign: 'right' });

    button.classList.toggle('is-active', active);

    if (action === 'undo') button.disabled = !ed.can().undo();
    if (action === 'redo') button.disabled = !ed.can().redo();
  }

  headingSelect.value = 'p';
  for (let level = 1; level <= 3; level++) {
    if (ed.isActive('heading', { level: level })) {
      headingSelect.value = String(level);
    }
  }
}

function showStatus(element, message) {
  element.textContent = message;
  element.hidden = !message;
}

function updateNoteActions() {
  const note = activeNote;
  if (!note) {
    saveTextButton.disabled = true;
    deleteNoteButton.disabled = true;
    editorElement.inert = false;
    formatToolbar.inert = true;
    showStatus(noteActionStatus, '');
    return;
  }

  const deleting = deletingNote === note;
  saveTextButton.disabled = !note.hasUnsavedText || note.isSaving === true || deleting;
  deleteNoteButton.disabled = note.isSaving === true || deletingNote !== null;
  editorElement.inert = deleting;
  formatToolbar.inert = deleting;

  let message = note.message || '';
  if (deleting) {
    message = 'Удаление…';
  } else if (note.isSaving) {
    message = 'Сохранение…';
  } else if (!message && note.hasUnsavedText) {
    message = 'Есть несохранённые изменения';
  }
  showStatus(noteActionStatus, message);
}

async function saveNoteContent() {
  const note = activeNote;
  if (!note || !note.hasUnsavedText || note.isSaving || deletingNote === note) return;

  const content = note.content;
  note.isSaving = true;
  updateNoteActions();
  try {
    await requestNotes(`/${note.id}`, 'PATCH', { content });
    if (note.content === content) {
      note.hasUnsavedText = false;
      note.message = 'Текст сохранён';
    }
  } catch (error) {
    console.error(error);
    note.message = 'Не удалось сохранить текст. Попробуйте ещё раз.';
  } finally {
    note.isSaving = false;
    updateNoteActions();
  }
}

async function deleteActiveNote() {
  const note = activeNote;
  if (!note || deletingNote || note.isSaving) return;

  let question = `Удалить заметку «${note.title}»?`;
  if (note.hasUnsavedText) question += ' Несохранённые изменения тоже будут удалены.';
  if (!window.confirm(question)) return;

  deletingNote = note;
  updateNoteActions();
  try {
    await requestNotes(`/${note.id}`, 'DELETE');
  } catch (error) {
    console.error(error);
    note.message = 'Не удалось удалить заметку. Попробуйте ещё раз.';
    return;
  } finally {
    deletingNote = null;
    updateNoteActions();
  }

  const index = notes.indexOf(note);
  notes.splice(index, 1);

  if (activeNote === note) {
    activeNote = notes[index] || notes[index - 1] || null;
    openNoteInEditor();
  }
  renderNavbar();
  if (notes.length === 0) showStatus(notesStatus, 'Заметок пока нет');
}

window.addEventListener('beforeunload', (event) => {
  for (const note of notes) {
    if (note.hasUnsavedText) {
      event.preventDefault();
      event.returnValue = true;
      return;
    }
  }
});

formatToolbar.addEventListener('mousedown', (event) => {
  if (event.target.closest('button')) {
    event.preventDefault();
  }
});

formatToolbar.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (button === null || editor === null) {
    return;
  }

  const chain = editor.chain().focus();
  const action = button.dataset.action;

  if (action === 'bold') chain.toggleBold().run();
  if (action === 'italic') chain.toggleItalic().run();
  if (action === 'underline') chain.toggleUnderline().run();
  if (action === 'strike') chain.toggleStrike().run();
  if (action === 'bulletList') chain.toggleBulletList().run();
  if (action === 'orderedList') chain.toggleOrderedList().run();
  if (action === 'highlight') chain.toggleHighlight().run();
  if (action === 'alignLeft') chain.setTextAlign('left').run();
  if (action === 'alignCenter') chain.setTextAlign('center').run();
  if (action === 'alignRight') chain.setTextAlign('right').run();
  if (action === 'undo') chain.undo().run();
  if (action === 'redo') chain.redo().run();
});

headingSelect.addEventListener('change', () => {
  if (editor === null) {
    return;
  }

  if (headingSelect.value === 'p') {
    editor.chain().focus().setParagraph().run();
  } else {
    editor.chain().focus().setHeading({ level: Number(headingSelect.value) }).run();
  }
});

searchInput.addEventListener('input', renderNavbar);
saveTextButton.addEventListener('click', saveNoteContent);
deleteNoteButton.addEventListener('click', deleteActiveNote);
addButton.addEventListener('click', openModal);
saveButton.addEventListener('click', saveNote);
cancelButton.addEventListener('click', closeModal);

modal.addEventListener('click', (event) => {
  if (event.target === modal) {
    closeModal();
  }
});

loadNotes();
