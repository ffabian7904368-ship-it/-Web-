import { Editor } from 'https://esm.sh/@tiptap/core@2.27.3';
import StarterKit from 'https://esm.sh/@tiptap/starter-kit@2.27.3';
import Underline from 'https://esm.sh/@tiptap/extension-underline@2.27.3';
import TextAlign from 'https://esm.sh/@tiptap/extension-text-align@2.27.3';
import Highlight from 'https://esm.sh/@tiptap/extension-highlight@2.27.3';
import Placeholder from 'https://esm.sh/@tiptap/extension-placeholder@2.27.3';

const days = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];


let notes = [];
let activeNoteId = null;
const unsavedNotes = new Set();
const savingNotes = new Set();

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
const saveStatus = document.getElementById('save-status');
const retrySave = document.getElementById('retry-save');

let editor = null; 



async function requestNotes(path = '', method = 'GET', data) {
  const options = { method, cache: 'no-store' };
  if (data !== undefined) {
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify(data);
  }

  const response = await fetch('/api/notes' + path, options);
  if (!response.ok) throw new Error(`Ошибка API: ${response.status}`);
  return response.json();
}

async function importLocalNotes() {
  const saved = localStorage.getItem('notesApp');
  const imported = localStorage.getItem('notesAppImported');
  if (saved === null && imported === null) return null;

  if (saved !== null && imported !== 'true') {
    const localNotes = JSON.parse(saved).notes;
    for (const note of localNotes) {
      await requestNotes('/import', 'POST', note);
    }
  }
  return { saved, imported };
}

function removeLocalNotes(snapshot) {
  if (localStorage.getItem('notesApp') !== snapshot.saved ||
      localStorage.getItem('notesAppImported') !== snapshot.imported) {
    return;
  }

  localStorage.removeItem('notesApp');
  localStorage.removeItem('notesAppImported');
}

function showStatus(element, message) {
  element.textContent = message;
  element.hidden = !message;
}

async function loadNotes() {
  let localSnapshot = null;
  let importMessage = '';
  try {
    localSnapshot = await importLocalNotes();
  } catch (error) {
    console.error(error);
    importMessage = 'Перенос заметок из браузера не завершён. Обновите страницу, чтобы повторить.';
  }

  try {
    notes = await requestNotes();
    if (localSnapshot) {
      try {
        removeLocalNotes(localSnapshot);
      } catch (error) {
        console.error(error);
        importMessage = 'Заметки загружены. Старую копию в браузере удалить не удалось.';
      }
    }
    if (notes.length > 0) {
      activeNoteId = notes[0].id;
    }
    addButton.disabled = false;
    showStatus(notesStatus, importMessage || (notes.length === 0 ? 'Заметок пока нет' : ''));
    renderNavbar();
    openNoteInEditor();
  } catch (error) {
    console.error(error);
    showStatus(notesStatus, 'Не удалось загрузить заметки. Обновите страницу, чтобы повторить.');
  }
}

function updateSaveStatus() {
  const saveFailed = unsavedNotes.size > savingNotes.size;
  retrySave.hidden = !saveFailed;
  if (saveFailed) {
    showStatus(saveStatus, 'Не удалось сохранить изменения');
  } else {
    showStatus(saveStatus, savingNotes.size > 0 ? 'Сохранение…' : '');
  }
}

async function saveNoteContent(note) {
  if (savingNotes.has(note)) return;

  savingNotes.add(note);
  updateSaveStatus();
  try {
    let content;
    do {
      content = note.content;
      await requestNotes(`/${note.id}`, 'PATCH', { content });
    } while (note.content !== content);
    unsavedNotes.delete(note);
  } catch (error) {
    console.error(error);
  } finally {
    savingNotes.delete(note);
    updateSaveStatus();
  }
}

retrySave.addEventListener('click', () => {
  for (const note of unsavedNotes) saveNoteContent(note);
});

window.addEventListener('beforeunload', (event) => {
  if (unsavedNotes.size === 0) return;
  event.preventDefault();
  event.returnValue = true;
});

function openNoteInEditor() {
  if (editor !== null) {
    editor.destroy();
    editor = null;
  }
  editorElement.innerHTML = '';

  const note = notes.find((item) => item.id === activeNoteId);
  formatToolbar.inert = !note;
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

    
    onUpdate: ({ editor }) => {
      note.content = editor.getHTML();
      unsavedNotes.add(note);
      saveNoteContent(note);
      if (searchInput.value.trim()) renderNavbar();
    },

   
    onTransaction: ({ editor }) => {
      updateToolbar(editor);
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



function getNoteHTML(note) {
  const rootElement = document.createElement('div');
  rootElement.classList.add('note');
  if (note.id === activeNoteId) {
    rootElement.classList.add('note--active');
  }

  
  const noteDate = new Date(note.date + 'T00:00:00');

  const dateElement = document.createElement('div');
  dateElement.classList.add('note__date');

  const num = document.createElement('div');
  num.classList.add('note__date-number');
  num.innerHTML = noteDate.getDate();

  const day = document.createElement('div');
  day.classList.add('note__date-day');
  day.innerHTML = days[(noteDate.getDay() + 6) % 7];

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
    
    if (note.id === activeNoteId) {
      return;
    }
    activeNoteId = note.id;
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
  return fields.some((text) => text.toLowerCase().includes(query));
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
  activeNoteId = newNote.id;
  searchInput.value = '';
  renderNavbar();
  openNoteInEditor();      
  closeModal();
}

searchInput.addEventListener('input', renderNavbar);
addButton.addEventListener('click', openModal);
saveButton.addEventListener('click', saveNote);
cancelButton.addEventListener('click', closeModal);


modal.addEventListener('click', (event) => {
  if (event.target === modal) {
    closeModal();
  }
});


loadNotes();
