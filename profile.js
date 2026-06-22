/* ==========================================================================
   Prodify // User Profile Controller
   Handles profile data population, validation, local persistence, and routing.
   ========================================================================== */

let currentUser = null;
let users = [];

// Run on page load
document.addEventListener('DOMContentLoaded', () => {
  initProfilePage();
});

function initProfilePage() {
  // 1. Sync theme from localStorage
  const savedTheme = localStorage.getItem('prodify_theme') || 'dark';
  document.documentElement.setAttribute('data-theme', savedTheme);

  // 2. Validate user session
  const currentUserId = localStorage.getItem('prodify_current_user_id');
  const savedUsers = localStorage.getItem('prodify_users');
  users = savedUsers ? JSON.parse(savedUsers) : [];
  currentUser = users.find(u => u.id === currentUserId);

  if (!currentUser) {
    // Redirect to index page if not authenticated
    window.location.href = 'index.html';
    return;
  }

  // 3. Populate form fields
  document.getElementById('profile-fullname').value = currentUser.name || '';
  document.getElementById('profile-email').value = currentUser.email || '';
  document.getElementById('profile-country-code').value = currentUser.countryCode || '+91';
  document.getElementById('profile-phone').value = currentUser.phone || '';
  document.getElementById('profile-dob').value = currentUser.dob || '';

  // 4. Initialize Lucide SVGs
  if (typeof lucide !== 'undefined') {
    lucide.createIcons();
  }
}

// Handle Form Submission & Save Changes
function handleProfileSave(e) {
  e.preventDefault();

  if (!currentUser) return;

  const newName = document.getElementById('profile-fullname').value.trim();
  const countryCode = document.getElementById('profile-country-code').value;
  const phone = document.getElementById('profile-phone').value.trim();
  const dob = document.getElementById('profile-dob').value;

  if (!newName) {
    alert('Full Name is required.');
    return;
  }

  // Contact number validity check (optional field, but if provided must be valid)
  if (phone !== '') {
    // Strip spacing, dashes, and parentheses to isolate digits
    const digits = phone.replace(/[^0-9]/g, '');
    if (digits.length < 7 || digits.length > 15) {
      alert('Please enter a valid Contact Number (7 to 15 digits).');
      return;
    }
  }

  // Update current user details
  currentUser.name = newName;
  currentUser.countryCode = countryCode;
  currentUser.phone = phone;
  currentUser.dob = dob;

  // Persist back to users collection database
  const userIndex = users.findIndex(u => u.id === currentUser.id);
  if (userIndex !== -1) {
    users[userIndex] = currentUser;
    localStorage.setItem('prodify_users', JSON.stringify(users));
  }

  alert('Profile updated successfully!');
  
  // Return to task dashboard workspace page
  window.location.href = 'index.html';
}
