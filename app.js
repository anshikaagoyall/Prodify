/* ==========================================================================
   Prodify Application Engine
   CRUD, LocalStorage, NLP Smart Parsing, Theme Control
   ========================================================================== */

// --- Global Application State ---
let state = {
  tasks: [],
  viewMode: 'list', // 'list' or 'board'
  theme: 'dark', // 'dark', 'light'
  currentUser: null, // Holds currently logged-in user: { id, name, email }
  users: [], // Array of all registered user objects
  filters: {
    search: '',
    category: 'all',
    priority: 'all',
    sort: 'due-asc'
  },
  editingTaskId: null,
  manualOverrides: {
    title: false,
    category: false,
    priority: false,
    dueDate: false,
    dueTime: false
  }
};

// --- Audio Synth Engine Removed ---

// --- Smart NLP Task Parsing Engine ---
const NLPParser = {
  parse(text) {
    if (!text) return null;

    let title = text.trim();
    let category = '';
    let priority = 'medium';
    let dueDate = '';
    let dueTime = '';

    // 1. Extract Category Tags: e.g. #work, #personal
    const categoryMatch = title.match(/#(\w+)/);
    if (categoryMatch) {
      category = categoryMatch[1].toLowerCase();
      // Remove all occurrences of category tags from title
      title = title.replace(/#\w+/g, '');
    }

    // 2. Extract Priority Flag: e.g. !high, !medium, !low
    const priorityMatch = title.match(/!(high|medium|low)/i);
    if (priorityMatch) {
      priority = priorityMatch[1].toLowerCase();
      title = title.replace(/!(high|medium|low)/gi, '');
    }

    // 3. Extract Due Date and Time
    const now = new Date();
    let targetDate = new Date();
    let hasDate = false;

    // Helper regex checks
    const todayRegex = /\b(today)\b/i;
    const tomorrowRegex = /\b(tomorrow)\b/i;
    const inDaysRegex = /\bin\s+(\d+)\s+days?\b/i;
    const weekdayRegex = /\b(next\s+)?(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i;
    const isoDateRegex = /\b(\d{4})[-/](\d{2})[-/](\d{2})\b/;
    
    // Time regex checks: e.g., "at 5pm", "at 14:30", "at 9am", "at 9"
    const timeRegex = /\bat\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i;

    // Parse specific ISO-like Date first (YYYY-MM-DD)
    const isoMatch = title.match(isoDateRegex);
    if (isoMatch) {
      targetDate = new Date(isoMatch[1], isoMatch[2] - 1, isoMatch[3]);
      title = title.replace(isoDateRegex, '');
      hasDate = true;
    } 
    // Parse "today"
    else if (todayRegex.test(title)) {
      targetDate = new Date();
      title = title.replace(todayRegex, '');
      hasDate = true;
    } 
    // Parse "tomorrow"
    else if (tomorrowRegex.test(title)) {
      targetDate.setDate(now.getDate() + 1);
      title = title.replace(tomorrowRegex, '');
      hasDate = true;
    } 
    // Parse "in N days"
    else if (inDaysRegex.test(title)) {
      const days = parseInt(title.match(inDaysRegex)[1]);
      targetDate.setDate(now.getDate() + days);
      title = title.replace(inDaysRegex, '');
      hasDate = true;
    } 
    // Parse Weekdays: e.g., "friday" or "next monday"
    else {
      const weekdayMatch = title.match(weekdayRegex);
      if (weekdayMatch) {
        const isNext = !!weekdayMatch[1];
        const dayName = weekdayMatch[2].toLowerCase();
        const daysOfWeek = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
        const targetDayIndex = daysOfWeek.indexOf(dayName);
        const currentDayIndex = now.getDay();
        
        let daysToAdd = targetDayIndex - currentDayIndex;
        if (daysToAdd <= 0) daysToAdd += 7; // Next week's weekday if past
        if (isNext && daysToAdd < 7) daysToAdd += 7; // Specifically "next" weekday
        
        targetDate.setDate(now.getDate() + daysToAdd);
        title = title.replace(weekdayRegex, '');
        hasDate = true;
      }
    }

    // Parse Time: e.g., "at 5pm" or "at 14:30"
    const timeMatch = title.match(timeRegex);
    if (timeMatch) {
      let hours = parseInt(timeMatch[1]);
      const minutes = timeMatch[2] ? parseInt(timeMatch[2]) : 0;
      const ampm = timeMatch[3] ? timeMatch[3].toLowerCase() : null;

      if (ampm) {
        if (ampm === 'pm' && hours < 12) hours += 12;
        if (ampm === 'am' && hours === 12) hours = 0;
      }

      targetDate.setHours(hours, minutes, 0, 0);
      dueTime = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
      title = title.replace(timeRegex, '');
    } else {
      // Default to 12:00 PM if time not specified but date is
      if (hasDate) {
        dueTime = '12:00';
        targetDate.setHours(12, 0, 0, 0);
      }
    }

    // Clean up title (remove prepositions like "by", "on", "at" from ends)
    title = title
      .replace(/\s+/g, ' ') // Collapse multiple spaces
      .replace(/\b(by|on|at|due)\b\s*$/i, '') // Remove trailing prepositions
      .trim();

    if (hasDate) {
      const yyyy = targetDate.getFullYear();
      const mm = String(targetDate.getMonth() + 1).padStart(2, '0');
      const dd = String(targetDate.getDate()).padStart(2, '0');
      dueDate = `${yyyy}-${mm}-${dd}`;
    }

    return {
      title: title || text, // Fallback if name is stripped empty
      category: category || 'general',
      priority,
      dueDate,
      dueTime
    };
  }
};

// --- Core Application Controller ---

// Init App on Page Load
document.addEventListener('DOMContentLoaded', () => {
  loadThemeSettings();
  loadData();
  
  // Set date display in header
  const dateOptions = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
  document.getElementById('current-date-display').textContent = new Date().toLocaleDateString('en-US', dateOptions);
  
  // Attach live preview event to the smart input field
  const inputField = document.getElementById('task-input-field');
  inputField.addEventListener('input', handleLiveParsePreview);

  // Bind manual overrides listeners
  document.getElementById('nlp-override-title').addEventListener('input', () => state.manualOverrides.title = true);
  document.getElementById('nlp-override-category').addEventListener('input', () => state.manualOverrides.category = true);
  document.getElementById('nlp-override-priority').addEventListener('change', () => state.manualOverrides.priority = true);
  document.getElementById('nlp-override-duedate').addEventListener('change', () => state.manualOverrides.dueDate = true);
  document.getElementById('nlp-override-duetime').addEventListener('change', () => state.manualOverrides.dueTime = true);

  render();
});

// Load users, tasks & configurations from localStorage
function loadData() {
  // Load users database
  const savedUsers = localStorage.getItem('prodify_users');
  state.users = savedUsers ? JSON.parse(savedUsers) : [];
  
  // Initialize sample data for first-time users if users is empty
  if (state.users.length === 0) {
    const legacyTasks = localStorage.getItem('prodify_tasks');
    const parsedLegacy = legacyTasks ? JSON.parse(legacyTasks) : null;
    
    const demoUser = {
      id: 'demo-user-id',
      name: 'Demo User',
      email: 'demo@prodify.com',
      passwordHash: hashPassword('password'),
      tasks: parsedLegacy || getMockTasks()
    };
    
    state.users.push(demoUser);
    localStorage.setItem('prodify_users', JSON.stringify(state.users));
  }
  
  // Load current session user ID
  const currentUserId = localStorage.getItem('prodify_current_user_id');
  const user = state.users.find(u => u.id === currentUserId);
  
  if (user) {
    state.currentUser = user;
    state.tasks = user.tasks || [];
  } else {
    state.currentUser = null;
    state.tasks = [];
  }
  
  // Update view mode
  const savedView = localStorage.getItem('prodify_view_mode');
  if (savedView) {
    setViewMode(savedView);
  }

  // Update theme settings
  const savedTheme = localStorage.getItem('prodify_theme');
  if (savedTheme) {
    setTheme(savedTheme);
  }
  
  toggleAuthDisplay();
}

// Write current state to local storage
function saveData() {
  if (state.currentUser) {
    state.currentUser.tasks = state.tasks;
    const userIndex = state.users.findIndex(u => u.id === state.currentUser.id);
    if (userIndex !== -1) {
      state.users[userIndex] = state.currentUser;
      localStorage.setItem('prodify_users', JSON.stringify(state.users));
    }
  }
}

// Toggle authentication display container overlay
function toggleAuthDisplay() {
  const authContainer = document.getElementById('auth-container');
  const appContainer = document.getElementById('app-container');
  
  if (state.currentUser) {
    authContainer.classList.add('hidden');
    appContainer.classList.remove('hidden');
    
    // Set dynamic dashboard header and profile details
    document.getElementById('main-heading').textContent = `${state.currentUser.name}'s Dashboard`;
    document.getElementById('user-display-name').textContent = state.currentUser.name;
    document.getElementById('user-display-email').textContent = state.currentUser.email;
    document.getElementById('user-avatar').textContent = getUserInitials(state.currentUser.name);
    
    // Sync external profile button trigger names
    const rightSidebarProfileName = document.getElementById('right-sidebar-profile-name');
    if (rightSidebarProfileName) {
      rightSidebarProfileName.textContent = state.currentUser.name;
    }
    const mobileDrawerProfileName = document.getElementById('mobile-drawer-profile-name');
    if (mobileDrawerProfileName) {
      mobileDrawerProfileName.textContent = state.currentUser.name;
    }
  } else {
    authContainer.classList.remove('hidden');
    appContainer.classList.add('hidden');
  }
}

// Helper to extract user initials for avatar bubble
function getUserInitials(name) {
  if (!name) return '??';
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return parts[0].substring(0, 2).toUpperCase();
}

// Simple local password hashing for demonstration safety
function hashPassword(password) {
  let hash = 0;
  for (let i = 0; i < password.length; i++) {
    const char = password.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash |= 0; // Convert to 32bit integer
  }
  return 'p_hash_' + hash;
}

// Switch auth tabs (Sign In vs Sign Up)
function switchAuthTab(tab) {
  const signinTab = document.getElementById('auth-tab-signin');
  const signupTab = document.getElementById('auth-tab-signup');
  const signinForm = document.getElementById('signin-form');
  const signupForm = document.getElementById('signup-form');
  const errorBox = document.getElementById('auth-error-msg');
  
  errorBox.classList.add('hidden');
  errorBox.textContent = '';
  
  if (tab === 'signin') {
    signinTab.classList.add('active');
    signupTab.classList.remove('active');
    signinForm.classList.remove('hidden');
    signupForm.classList.add('hidden');
  } else {
    signinTab.classList.remove('active');
    signupTab.classList.add('active');
    signinForm.classList.add('hidden');
    signupForm.classList.remove('hidden');
  }
}

// Process Sign In Form submission
function handleSignInSubmit(e) {
  e.preventDefault();
  
  const emailInput = document.getElementById('signin-email');
  const passwordInput = document.getElementById('signin-password');
  const errorBox = document.getElementById('auth-error-msg');
  
  const email = emailInput.value.trim().toLowerCase();
  const password = passwordInput.value;
  
  // Verify email validity
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    errorBox.textContent = 'Please enter a valid email address.';
    errorBox.classList.remove('hidden');
    return;
  }
  
  const user = state.users.find(u => u.email === email);
  if (user && user.passwordHash === hashPassword(password)) {
    state.currentUser = user;
    state.tasks = user.tasks || [];
    
    localStorage.setItem('prodify_current_user_id', user.id);
    
    // Reset inputs
    emailInput.value = '';
    passwordInput.value = '';
    errorBox.classList.add('hidden');
    
    toggleAuthDisplay();
    render();
  } else {
    errorBox.textContent = 'Invalid email or password.';
    errorBox.classList.remove('hidden');
  }
}

// Process Sign Up Form submission
function handleSignUpSubmit(e) {
  e.preventDefault();
  
  const nameInput = document.getElementById('signup-name');
  const emailInput = document.getElementById('signup-email');
  const passwordInput = document.getElementById('signup-password');
  const confirmInput = document.getElementById('signup-confirm-password');
  const errorBox = document.getElementById('auth-error-msg');
  
  const name = nameInput.value.trim();
  const email = emailInput.value.trim().toLowerCase();
  const password = passwordInput.value;
  const confirmPassword = confirmInput.value;
  
  // Verify email validity
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    errorBox.textContent = 'Please enter a valid email address.';
    errorBox.classList.remove('hidden');
    return;
  }
  
  if (password !== confirmPassword) {
    errorBox.textContent = 'Passwords do not match.';
    errorBox.classList.remove('hidden');
    return;
  }
  
  if (password.length < 6) {
    errorBox.textContent = 'Password must be at least 6 characters.';
    errorBox.classList.remove('hidden');
    return;
  }
  
  const emailExists = state.users.some(u => u.email === email);
  if (emailExists) {
    errorBox.textContent = 'Email address already registered.';
    errorBox.classList.remove('hidden');
    return;
  }
  
  // Register new user object
  const newUser = {
    id: 'user-' + Date.now() + Math.random().toString(36).substr(2, 5),
    name: name,
    email: email,
    passwordHash: hashPassword(password),
    tasks: [] // Fresh user profile starts with an empty task list
  };
  
  state.users.push(newUser);
  localStorage.setItem('prodify_users', JSON.stringify(state.users));
  
  state.currentUser = newUser;
  state.tasks = newUser.tasks;
  localStorage.setItem('prodify_current_user_id', newUser.id);
  
  // Reset fields
  nameInput.value = '';
  emailInput.value = '';
  passwordInput.value = '';
  confirmInput.value = '';
  errorBox.classList.add('hidden');
  
  toggleAuthDisplay();
  render();
}

// Process session Logout
function handleLogout() {
  state.currentUser = null;
  state.tasks = [];
  
  localStorage.removeItem('prodify_current_user_id');
  
  // Close drawer if open
  const drawer = document.getElementById('mobile-controls-drawer');
  if (drawer) drawer.classList.add('hidden');
  
  toggleAuthDisplay();
  render();
}

// Toggle password visibility (show/hide eyes)
function togglePasswordVisibility(fieldId) {
  const input = document.getElementById(fieldId);
  const button = input.nextElementSibling;
  const icon = button.querySelector('i');
  
  if (input.type === 'password') {
    input.type = 'text';
    icon.setAttribute('data-lucide', 'eye-off');
  } else {
    input.type = 'password';
    icon.setAttribute('data-lucide', 'eye');
  }
  
  // Re-run Lucide icons translation
  lucide.createIcons();
}

// Generate demo tasks for first-time use
function getMockTasks() {
  return [
    {
      id: 'demo-1',
      title: 'Review landing page design mockups',
      description: 'Check mobile layouts, glassmorphism filters, and hover transitions.',
      category: 'work',
      priority: 'high',
      status: 'in-progress',
      dueDate: new Date().toISOString().split('T')[0], // today
      dueTime: '17:00',
      createdAt: new Date().toISOString()
    },
    {
      id: 'demo-2',
      title: 'Schedule dentist appointment',
      description: 'Standard cleaning checkup.',
      category: 'personal',
      priority: 'low',
      status: 'todo',
      dueDate: new Date(Date.now() + 86400000 * 3).toISOString().split('T')[0], // in 3 days
      dueTime: '10:00',
      createdAt: new Date().toISOString()
    },
    {
      id: 'demo-3',
      title: 'Code dashboard charts component',
      description: 'Integrate SVG arcs and responsive flex box lists.',
      category: 'work',
      priority: 'high',
      status: 'todo',
      dueDate: new Date().toISOString().split('T')[0], // today
      dueTime: '21:00',
      createdAt: new Date().toISOString()
    },
    {
      id: 'demo-4',
      title: 'Water patio plants',
      description: 'Fiddle leaf fig needs extra water.',
      category: 'personal',
      priority: 'low',
      status: 'done',
      dueDate: new Date(Date.now() - 86400000).toISOString().split('T')[0], // yesterday
      dueTime: '09:00',
      createdAt: new Date().toISOString()
    }
  ];
}

// Reset all manual override flags
function resetManualOverrides() {
  state.manualOverrides = {
    title: false,
    category: false,
    priority: false,
    dueDate: false,
    dueTime: false
  };
}

// --- Live Parser Preview Logic ---
function handleLiveParsePreview() {
  const text = document.getElementById('task-input-field').value;
  const previewBox = document.getElementById('nlp-preview-box');
  
  if (!text.trim()) {
    previewBox.classList.add('hidden');
    resetManualOverrides();
    return;
  }
  
  const parsed = NLPParser.parse(text);
  if (parsed) {
    previewBox.classList.remove('hidden');
    
    // Select override input elements
    const titleInput = document.getElementById('nlp-override-title');
    const categoryInput = document.getElementById('nlp-override-category');
    const prioritySelect = document.getElementById('nlp-override-priority');
    const dateInput = document.getElementById('nlp-override-duedate');
    const timeInput = document.getElementById('nlp-override-duetime');
    
    // Only update preview fields if they have NOT been overridden manually
    if (!state.manualOverrides.title && document.activeElement !== titleInput) {
      titleInput.value = parsed.title;
    }
    if (!state.manualOverrides.category && document.activeElement !== categoryInput) {
      categoryInput.value = parsed.category || 'general';
    }
    if (!state.manualOverrides.priority && document.activeElement !== prioritySelect) {
      prioritySelect.value = parsed.priority || 'medium';
    }
    if (!state.manualOverrides.dueDate && document.activeElement !== dateInput) {
      dateInput.value = parsed.dueDate || '';
    }
    if (!state.manualOverrides.dueTime && document.activeElement !== timeInput) {
      timeInput.value = parsed.dueTime || '';
    }
  }
}

// Update override details directly from helper pill clicks without appending to text box
function insertHelperText(str) {
  const previewBox = document.getElementById('nlp-preview-box');
  previewBox.classList.remove('hidden');
  
  // Pre-fill Title with main input if currently blank in the override title input
  const mainField = document.getElementById('task-input-field');
  const titleInput = document.getElementById('nlp-override-title');
  if (!titleInput.value.trim()) {
    titleInput.value = mainField.value.trim() || 'New Task';
  }
  
  if (str.startsWith('#')) {
    const category = str.slice(1).toLowerCase();
    document.getElementById('nlp-override-category').value = category;
    state.manualOverrides.category = true;
  } else if (str.startsWith('!')) {
    const priority = str.slice(1).toLowerCase();
    document.getElementById('nlp-override-priority').value = priority;
    state.manualOverrides.priority = true;
  } else {
    // Parse helper text relative to dates
    const parsedDate = NLPParser.parse("due " + str);
    if (parsedDate) {
      if (parsedDate.dueDate) {
        document.getElementById('nlp-override-duedate').value = parsedDate.dueDate;
        state.manualOverrides.dueDate = true;
      }
      if (parsedDate.dueTime) {
        document.getElementById('nlp-override-duetime').value = parsedDate.dueTime;
        state.manualOverrides.dueTime = true;
      }
    }
  }
}

// Handle Smart Form submission
function handleTaskSubmit(e) {
  e.preventDefault();
  
  const inputField = document.getElementById('task-input-field');
  const text = inputField.value.trim();
  
  if (!text) return;
  
  // Read final details from the override input fields in the preview box
  const title = document.getElementById('nlp-override-title').value.trim() || text;
  const category = document.getElementById('nlp-override-category').value.trim().toLowerCase() || 'general';
  const priority = document.getElementById('nlp-override-priority').value || 'medium';
  const dueDate = document.getElementById('nlp-override-duedate').value || '';
  const dueTime = document.getElementById('nlp-override-duetime').value || '';
  
  const newTask = {
    id: 'task-' + Date.now() + Math.random().toString(36).substr(2, 5),
    title: title,
    description: '',
    category: category,
    priority: priority,
    status: 'todo',
    dueDate: dueDate,
    dueTime: dueTime,
    createdAt: new Date().toISOString()
  };
  
  state.tasks.push(newTask);
  saveData();
  
  // Reset Form, Previews, & Overrides
  inputField.value = '';
  document.getElementById('nlp-preview-box').classList.add('hidden');
  resetManualOverrides();
  
  render();
}

// --- CRUD Operations ---

// Toggle Task Status between Done/Todo
function toggleTaskCompletion(taskId) {
  const task = state.tasks.find(t => t.id === taskId);
  if (task) {
    if (task.status === 'done') {
      task.status = 'todo';
    } else {
      task.status = 'done';
    }
    saveData();
    render();
  }
}

// Open Edit modal populated with task values
function openEditModal(taskId) {
  const task = state.tasks.find(t => t.id === taskId);
  if (!task) return;

  state.editingTaskId = taskId;
  
  document.getElementById('edit-task-id').value = task.id;
  document.getElementById('edit-task-title').value = task.title;
  document.getElementById('edit-task-desc').value = task.description || '';
  document.getElementById('edit-task-category').value = task.category || '';
  document.getElementById('edit-task-priority').value = task.priority;
  document.getElementById('edit-task-status').value = task.status;
  document.getElementById('edit-task-duedate').value = task.dueDate || '';
  document.getElementById('edit-task-duetime').value = task.dueTime || '';
  
  const modal = document.getElementById('edit-task-modal');
  modal.classList.remove('hidden');
  document.getElementById('edit-task-title').focus();
}

function closeEditModal() {
  document.getElementById('edit-task-modal').classList.add('hidden');
  state.editingTaskId = null;
}

// Handle Modal Click Outside to Close
function handleModalOverlayClick(e) {
  if (e.target.classList.contains('modal-overlay')) {
    closeEditModal();
  }
}

// Process modal details form submission
function handleEditTaskSubmit(e) {
  e.preventDefault();
  
  const taskId = document.getElementById('edit-task-id').value;
  const task = state.tasks.find(t => t.id === taskId);
  
  if (task) {
    task.title = document.getElementById('edit-task-title').value.trim();
    task.description = document.getElementById('edit-task-desc').value.trim();
    task.category = document.getElementById('edit-task-category').value.trim().toLowerCase() || 'general';
    task.priority = document.getElementById('edit-task-priority').value;
    task.status = document.getElementById('edit-task-status').value;
    task.dueDate = document.getElementById('edit-task-duedate').value;
    task.dueTime = document.getElementById('edit-task-duetime').value;
    
    saveData();
    closeEditModal();
    render();
  }
}

// Trigger CSS animation then delete task
function deleteTask(taskId) {
  // Find card in DOM
  const cards = document.querySelectorAll(`[data-task-id="${taskId}"]`);
  cards.forEach(card => card.classList.add('fade-out'));
  
  // Wait for animation to finish
  setTimeout(() => {
    state.tasks = state.tasks.filter(t => t.id !== taskId);
    saveData();
    render();
  }, 300);
}

// Clear all tasks marked 'done'
function clearCompletedTasks() {
  const originalLength = state.tasks.length;
  state.tasks = state.tasks.filter(t => t.status !== 'done');
  
  if (state.tasks.length < originalLength) {
    saveData();
    render();
  }
}

// --- Render Engine & UI Bindings ---

function render() {
  // Get filtered and sorted tasks
  const filteredTasks = getProcessedTasks();
  
  // Render Lists
  renderListView(filteredTasks);
  renderBoardView(filteredTasks);
  
  // Update Empty State
  const emptyState = document.getElementById('empty-state');
  if (filteredTasks.length === 0) {
    emptyState.classList.remove('hidden');
  } else {
    emptyState.classList.add('hidden');
  }
  
  // Update Header Statistics
  updateStatistics();
  
  // Populate category filter dropdowns
  updateCategoryDropdown();

  // Trigger Lucide SVG icon render
  lucide.createIcons();
}

// Filter, search, and sort tasks based on state
function getProcessedTasks() {
  return state.tasks
    .filter(task => {
      // 1. Search Query
      const query = state.filters.search.toLowerCase().trim();
      const matchSearch = task.title.toLowerCase().includes(query) || 
                          task.description.toLowerCase().includes(query) ||
                          task.category.toLowerCase().includes(query);
      
      // 2. Category Filter
      const matchCategory = state.filters.category === 'all' || task.category === state.filters.category;
      
      // 3. Priority Filter
      const matchPriority = state.filters.priority === 'all' || task.priority === state.filters.priority;
      
      return matchSearch && matchCategory && matchPriority;
    })
    .sort((a, b) => {
      const sort = state.filters.sort;
      
      if (sort === 'due-asc') {
        if (!a.dueDate) return 1;
        if (!b.dueDate) return -1;
        const dateA = new Date(a.dueDate + 'T' + (a.dueTime || '00:00'));
        const dateB = new Date(b.dueDate + 'T' + (b.dueTime || '00:00'));
        return dateA - dateB;
      }
      if (sort === 'due-desc') {
        if (!a.dueDate) return 1;
        if (!b.dueDate) return -1;
        const dateA = new Date(a.dueDate + 'T' + (a.dueTime || '00:00'));
        const dateB = new Date(b.dueDate + 'T' + (b.dueTime || '00:00'));
        return dateB - dateA;
      }
      if (sort === 'priority-desc') {
        const weights = { high: 3, medium: 2, low: 1 };
        return weights[b.priority] - weights[a.priority];
      }
      if (sort === 'priority-asc') {
        const weights = { high: 3, medium: 2, low: 1 };
        return weights[a.priority] - weights[b.priority];
      }
      if (sort === 'created-desc') {
        return new Date(b.createdAt) - new Date(a.createdAt);
      }
      if (sort === 'created-asc') {
        return new Date(a.createdAt) - new Date(b.createdAt);
      }
      return 0;
    });
}

// Generate the HTML task cards for List view
function renderListView(tasks) {
  const container = document.getElementById('tasks-list-container');
  container.innerHTML = '';
  
  if (state.viewMode !== 'list') return;

  tasks.forEach(task => {
    const card = createTaskCardHTML(task);
    container.appendChild(card);
  });
}

// Generate the HTML task cards into Kanban Board columns
function renderBoardView(tasks) {
  const todoCol = document.getElementById('tasks-todo-list');
  const progressCol = document.getElementById('tasks-progress-list');
  const doneCol = document.getElementById('tasks-done-list');
  
  todoCol.innerHTML = '';
  progressCol.innerHTML = '';
  doneCol.innerHTML = '';
  
  // Update Board Header Count labels
  let counts = { todo: 0, 'in-progress': 0, done: 0 };
  
  tasks.forEach(task => {
    counts[task.status] = (counts[task.status] || 0) + 1;
  });
  
  document.getElementById('count-todo').textContent = counts['todo'];
  document.getElementById('count-progress').textContent = counts['in-progress'];
  document.getElementById('count-done').textContent = counts['done'];

  if (state.viewMode !== 'board') return;

  tasks.forEach(task => {
    const card = createTaskCardHTML(task);
    if (task.status === 'todo') todoCol.appendChild(card);
    else if (task.status === 'in-progress') progressCol.appendChild(card);
    else if (task.status === 'done') doneCol.appendChild(card);
  });
}

// Shared component template for task cards
function createTaskCardHTML(task) {
  const isCompleted = task.status === 'done';
  const isOverdue = checkIsOverdue(task);
  
  const card = document.createElement('div');
  card.className = `glass-card task-card ${isCompleted ? 'completed-task' : ''} draggable`;
  card.setAttribute('draggable', 'true');
  card.setAttribute('data-task-id', task.id);
  card.addEventListener('dragstart', handleDragStart);
  card.addEventListener('dragend', handleDragEnd);
  
  // Left side priority stripe
  const stripe = document.createElement('div');
  stripe.className = `priority-stripe stripe-${task.priority}`;
  card.appendChild(stripe);
  
  // HTML Template Layout
  card.innerHTML += `
    <div class="task-check-wrapper" onclick="event.stopPropagation()">
      <input 
        type="checkbox" 
        id="check-${task.id}" 
        class="task-checkbox" 
        ${isCompleted ? 'checked' : ''} 
        onchange="toggleTaskCompletion('${task.id}')"
      >
      <label for="check-${task.id}" class="custom-checkbox">
        <i data-lucide="check"></i>
      </label>
    </div>
    
    <div class="task-main-details" onclick="openEditModal('${task.id}')">
      <div class="task-title-line">
        <span class="task-title">${escapeHTML(task.title)}</span>
        <span class="badge-category prio-${task.priority}">${escapeHTML(task.category)}</span>
        <span class="badge-priority prio-${task.priority}">${task.priority}</span>
      </div>
      
      ${task.description ? `<p class="task-description-snippet">${escapeHTML(task.description)}</p>` : ''}
      
      <div class="task-meta-info">
        ${task.dueDate ? `
          <div class="meta-item">
            <i data-lucide="calendar"></i>
            <span class="date-text ${isOverdue ? 'overdue' : ''}">
              ${formatDueDateText(task.dueDate)} ${task.dueTime ? `@ ${task.dueTime}` : ''}
              ${isOverdue ? ' (Overdue)' : ''}
            </span>
          </div>
        ` : ''}
        <div class="meta-item">
          <i data-lucide="clock"></i>
          <span>${formatCreatedTime(task.createdAt)}</span>
        </div>
      </div>
    </div>
    
    <div class="task-actions-group" onclick="event.stopPropagation()">
      <button class="btn action-btn edit-btn" onclick="openEditModal('${task.id}')" title="Edit details">
        <i data-lucide="edit-3"></i>
      </button>
      <button class="btn action-btn delete-btn" onclick="deleteTask('${task.id}')" title="Delete task">
        <i data-lucide="trash"></i>
      </button>
    </div>
  `;
  
  return card;
}

// Parse dates for human readibility (e.g. 'Today', 'Tomorrow')
function formatDueDateText(dateStr) {
  const todayStr = new Date().toISOString().split('T')[0];
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowStr = tomorrow.toISOString().split('T')[0];
  
  if (dateStr === todayStr) return 'Today';
  if (dateStr === tomorrowStr) return 'Tomorrow';
  
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

// Calculate relative created dates (e.g. 'Just now', '2m ago')
function formatCreatedTime(createdStr) {
  const secs = Math.floor((new Date() - new Date(createdStr)) / 1000);
  if (secs < 60) return 'Just now';
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return new Date(createdStr).toLocaleDateString();
}

function checkIsOverdue(task) {
  if (task.status === 'done' || !task.dueDate) return false;
  
  const now = new Date();
  const dueDateTime = new Date(task.dueDate + 'T' + (task.dueTime || '23:59:59'));
  return dueDateTime < now;
}

// Update counters and the animated progress ring
function updateStatistics() {
  const total = state.tasks.length;
  const completed = state.tasks.filter(t => t.status === 'done').length;
  const pending = total - completed;
  const overdue = state.tasks.filter(t => checkIsOverdue(t)).length;
  
  document.getElementById('stat-pending-count').textContent = pending;
  document.getElementById('stat-completed-count').textContent = completed;
  document.getElementById('stat-overdue-count').textContent = overdue;
  
  // Progress Ring logic
  const percentage = total === 0 ? 0 : Math.round((completed / total) * 100);
  document.getElementById('stat-progress-text').textContent = `${percentage}%`;
  
  const circle = document.getElementById('stat-progress-ring');
  const radius = circle.r.baseVal.value;
  const circumference = radius * 2 * Math.PI;
  
  // Circle ring offset
  const offset = circumference - (percentage / 100) * circumference;
  circle.style.strokeDashoffset = offset;
}

// Update the list of options in category dropdown filters
function updateCategoryDropdown() {
  const select = document.getElementById('filter-category-select');
  const currentSelection = state.filters.category;
  
  // Gather unique categories
  const categories = new Set();
  state.tasks.forEach(t => {
    if (t.category) categories.add(t.category);
  });
  
  // Empty options except default 'All'
  select.innerHTML = '<option value="all">All Categories</option>';
  
  categories.forEach(cat => {
    const opt = document.createElement('option');
    opt.value = cat;
    opt.textContent = cat.charAt(0).toUpperCase() + cat.slice(1);
    if (cat === currentSelection) {
      opt.selected = true;
    }
    select.appendChild(opt);
  });
}

// --- Interface Actions / Toolbar Filters ---

function handleFilterChange() {
  state.filters.search = document.getElementById('search-filter-input').value;
  state.filters.category = document.getElementById('filter-category-select').value;
  state.filters.priority = document.getElementById('filter-priority-select').value;
  state.filters.sort = document.getElementById('sort-select').value;
  
  render();
}

// Switch dashboard modes (List view vs Kanban Board)
function setViewMode(mode) {
  state.viewMode = mode;
  localStorage.setItem('prodify_view_mode', mode);
  
  const listBtn = document.getElementById('nav-btn-list');
  const boardBtn = document.getElementById('nav-btn-board');
  
  const listBtnMobile = document.getElementById('nav-btn-list-mobile');
  const boardBtnMobile = document.getElementById('nav-btn-board-mobile');
  
  const listContainer = document.getElementById('tasks-list-container');
  const boardContainer = document.getElementById('tasks-board-container');
  
  if (mode === 'list') {
    if (listBtn) listBtn.classList.add('active');
    if (boardBtn) boardBtn.classList.remove('active');
    if (listBtnMobile) listBtnMobile.classList.add('active');
    if (boardBtnMobile) boardBtnMobile.classList.remove('active');
    listContainer.classList.remove('hidden');
    boardContainer.classList.add('hidden');
  } else {
    if (listBtn) listBtn.classList.remove('active');
    if (boardBtn) boardBtn.classList.add('active');
    if (listBtnMobile) listBtnMobile.classList.remove('active');
    if (boardBtnMobile) boardBtnMobile.classList.add('active');
    listContainer.classList.add('hidden');
    boardContainer.classList.remove('hidden');
  }
  
  // Close drawer if open
  const drawer = document.getElementById('mobile-controls-drawer');
  if (drawer) drawer.classList.add('hidden');
  
  render();
}

// --- Theme Selector Management ---
function setTheme(themeName) {
  state.theme = themeName;
  localStorage.setItem('prodify_theme', themeName);
  
  document.documentElement.setAttribute('data-theme', themeName);
  
  // Toggle Active theme button UI states
  document.querySelectorAll('.theme-btn').forEach(btn => {
    btn.classList.remove('active');
  });
  
  const activeBtn = document.getElementById(`theme-btn-${themeName}`);
  if (activeBtn) activeBtn.classList.add('active');
  
  const activeBtnMobile = document.getElementById(`theme-btn-${themeName}-mobile`);
  if (activeBtnMobile) activeBtnMobile.classList.add('active');
  
  // Close drawer if open
  const drawer = document.getElementById('mobile-controls-drawer');
  if (drawer) drawer.classList.add('hidden');
  
  render();
}

function loadThemeSettings() {
  const savedTheme = localStorage.getItem('prodify_theme') || 'dark';
  setTheme(savedTheme);
}

// Toggle mobile menu drawer visibility
function toggleMobileMenu() {
  const drawer = document.getElementById('mobile-controls-drawer');
  if (drawer) {
    drawer.classList.toggle('hidden');
    // Translate Lucide icons inside the drawer when toggled
    lucide.createIcons();
  }
}

// --- Drag & Drop Board Event Handling ---

let draggedTaskId = null;

function handleDragStart(e) {
  draggedTaskId = this.getAttribute('data-task-id');
  this.classList.add('dragging');
  
  // Set transfer type for drag
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', draggedTaskId);
}

function handleDragEnd() {
  this.classList.remove('dragging');
  draggedTaskId = null;
  
  // Remove hover indicators from all columns
  document.querySelectorAll('.board-column').forEach(col => {
    col.classList.remove('drag-over');
  });
}

function allowDrop(e) {
  e.preventDefault();
  const col = e.currentTarget;
  col.classList.add('drag-over');
}

document.querySelectorAll('.board-column').forEach(col => {
  col.addEventListener('dragleave', () => {
    col.classList.remove('drag-over');
  });
});

function handleDrop(e, statusValue) {
  e.preventDefault();
  const id = e.dataTransfer.getData('text/plain') || draggedTaskId;
  
  if (id) {
    const task = state.tasks.find(t => t.id === id);
    if (task && task.status !== statusValue) {
      task.status = statusValue;
      saveData();
      render();
    }
  }
}

// --- Backup & Restore (Import / Export JSON) ---

// Export tasks array as download trigger
function exportTasks() {
  const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(state.tasks, null, 2));
  const dlAnchorElem = document.createElement('a');
  dlAnchorElem.setAttribute("href", dataStr);
  
  const timestamp = new Date().toISOString().split('T')[0];
  dlAnchorElem.setAttribute("download", `prodifytasks_backup_${timestamp}.json`);
  dlAnchorElem.click();
}

// Load JSON file into task state
function importTasks(e) {
  const fileReader = new FileReader();
  fileReader.onload = function(event) {
    try {
      const parsed = JSON.parse(event.target.result);
      if (Array.isArray(parsed)) {
        state.tasks = parsed;
        saveData();
        render();
        alert('Tasks restored successfully!');
      } else {
        alert('Invalid backup structure. Must be a JSON array.');
      }
    } catch (err) {
      alert('Error parsing restore file. Make sure it is a valid JSON file.');
    }
  };
  
  if (e.target.files.length > 0) {
    fileReader.readAsText(e.target.files[0]);
  }
}

// --- Safety & Sanitization Helpers ---

function escapeHTML(str) {
  if (!str) return '';
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}


