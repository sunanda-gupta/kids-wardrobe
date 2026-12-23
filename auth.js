/* Login and online storage (Supabase). Loaded after app.js. */
let cloud = null;      // set when config.js is filled in
let userId = null;
let lastLoad = 0;
const appAddress = location.origin + location.pathname;
const say = (text) => { $('authMessage').textContent = text; };

/* ---------- Online database ---------- */
async function cloudGetAll(table) {
  const rows = [];
  for (let from = 0; ; from += 100) {
    const { data, error } = await cloud.from(table).select('data').order('id').range(from, from + 99);
    if (error) throw error;
    rows.push(...data.map((row) => row.data));
    if (data.length < 100) return rows;
  }
}

async function cloudSaveMany(table, records) {
  for (let from = 0; from < records.length; from += 20) {
    const part = records.slice(from, from + 20).map((record) => ({ id: record.id, data: record }));
    const { error } = await cloud.from(table).upsert(part, { onConflict: 'user_id,id' });
    if (error) throw error;
  }
}

async function cloudRemove(table, id) {
  const { error } = await cloud.from(table).delete().eq('id', id);
  if (error) throw error;
}

/* ---------- Screens ---------- */
function showLogin(recovering = false) {
  $('auth').hidden = false;
  $('appArea').hidden = true;
  $('authForm').hidden = recovering;
  $('newPasswordForm').hidden = !recovering;
}

async function showApp(user) {
  $('auth').hidden = true;
  $('appArea').hidden = false;
  if (user) {
    $('account').hidden = false;
    $('familyName').textContent = `Family ${user.user_metadata?.family_name || ''}`;
  }
  lastLoad = Date.now();
  await load();
}

function clearData() {
  userId = null;
  children = [];
  items = [];
  selected = null;
  $('childForm').reset();
  $('itemForm').reset();
  $('previews').replaceChildren();
  $('children').replaceChildren();
  $('items').replaceChildren();
}
/* ---------- Events ---------- */
$('authForm').onsubmit = async (event) => {
  event.preventDefault();
  const mode = event.submitter?.value || 'login';
  // Highlight the button that was clicked
  event.target.querySelectorAll('button').forEach((button) => {
    button.classList.toggle('secondary', button.value !== mode);
  });
  const form = event.target.elements;
  const email = form.email.value.trim();
  const password = form.password.value;
  const family = form.family.value.trim();
  if (!email) return say('Write your email first.');
  if (mode !== 'forgot' && password.length < 8) return say('The password needs at least 8 characters.');
  if (mode === 'signup' && !family) return say('Write your family last name.');

  say('Please wait...');
  let result;
  if (mode === 'login') result = await cloud.auth.signInWithPassword({ email, password });
  if (mode === 'signup') {
    result = await cloud.auth.signUp({ email, password,
      options: { data: { family_name: family }, emailRedirectTo: appAddress } });
  }
  if (mode === 'forgot') result = await cloud.auth.resetPasswordForEmail(email, { redirectTo: appAddress });

  if (result.error) {
    const limited = result.error.message.includes('rate limit');
    return say(limited ? 'Too many emails sent. Please try again in an hour.' : result.error.message);
  }
  if (mode === 'signup' && result.data.user?.identities?.length === 0) {
    return say('This email already has an account. Log in instead.');
  }
  form.password.value = '';
  if (mode === 'forgot') say('If the email has an account, a reset link is on its way.');
  else if (mode === 'signup' && !result.data.session) say('Check your email to confirm, then log in.');
  else say('');
};

$('newPasswordForm').onsubmit = async (event) => {
  event.preventDefault();
  const password = event.target.elements.password.value;
  const { data, error } = await cloud.auth.updateUser({ password });
  if (error) return say(error.message);
  say('');
  event.target.reset();
  await showApp(data.user);
};

$('logoutBtn').onclick = async () => {
  await cloud.auth.signOut({ scope: 'local' }); // the other parent stays logged in
};

// Copies what was saved in this browser before login existed
$('uploadBtn').onclick = async () => {
  const oldChildren = await getAll('children');
  const oldItems = await getAll('items');
  if (!oldChildren.length) return alert('Nothing is saved in this browser.');
  if (!confirm(`Upload ${oldChildren.length} child(ren) and ${oldItems.length} item(s)?`)) return;
  oldChildren.forEach((child) => delete child.photo);
  await cloudSaveMany('children', oldChildren);
  await cloudSaveMany('items', oldItems);
  await load();
  alert('Uploaded.');
};

window.addEventListener('unhandledrejection', (event) => {
  console.error(event.reason);
  alert('Could not save or load. Check your internet connection and reload the page.');
});

// Show the other parent's changes when you come back to the app
document.addEventListener('visibilitychange', () => {
  if (cloud && userId && !document.hidden && Date.now() - lastLoad > 60000) {
    lastLoad = Date.now();
    load();
  }
});

/* ---------- Start ---------- */
async function start() {
  try {
    db = await openDb();
  } catch (error) {
    if (!SUPABASE_URL) return alert('This browser does not allow saving. Try a normal (not private) window.');
  }

  if (!SUPABASE_URL || !SUPABASE_KEY) {
    $('note').textContent = 'Login is not set up yet. Details stay in this browser.';
    return showApp(null);
  }
  if (!window.supabase) {
    showLogin();
    return say('Could not reach the login service. Check your internet and reload.');
  }

  $('note').textContent = 'Shared family wardrobe.';
  cloud = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  let recovering = false;
  cloud.auth.onAuthStateChange((event, session) => {
    // setTimeout: Supabase advises against calling it again from inside this function
    setTimeout(() => {
      if (event === 'PASSWORD_RECOVERY') {
        recovering = true;
        return showLogin(true);
      }
      if (event === 'USER_UPDATED') recovering = false;
      if (!session) {
        clearData();
        return showLogin();
      }
      if (!recovering && session.user.id !== userId) {
        userId = session.user.id;
        showApp(session.user);
      }
    });
  });
}

start();
