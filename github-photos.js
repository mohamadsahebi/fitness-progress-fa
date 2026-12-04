'use strict';

const githubBase = 'https://api.github.com/repos/mohamadsahebi/fitness-progress-private';
const connectForm = byId('github-connect');
const githubStatus = byId('github-status');
const gallery = byId('github-gallery');
let githubToken = '';
let galleryLoad = 0;
const pendingPhotos = new Map();

async function githubRequest(token, path, options = {}) {
  const response = await fetch(githubBase + path, {
    method: options.method || 'GET',
    headers: {
      Authorization: 'Bearer ' + token,
      Accept: options.raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(options.body && {'Content-Type':'application/json'})
    },
    body: options.body && JSON.stringify(options.body),
    cache: 'no-store',
    redirect: 'error'
  });
  if (!response.ok) throw Object.assign(new Error('GitHub request failed'), {status:response.status});
  return options.raw ? response.blob() : response.json();
}

async function confirmPrivate(token) {
  const repository = await githubRequest(token, '');
  if (!repository.private || repository.visibility !== 'private') throw new Error('Repository must be private');
}

function photoPath(row) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(row.day) || !/^[a-z0-9-]{1,80}$/i.test(row.id)) {
    throw new Error('Invalid photo identifier');
  }
  return 'photos/' + row.day + '_' + row.id + '.jpg';
}

async function uploadPhoto(token, row) {
  const path = '/contents/' + photoPath(row);
  const existing = pendingPhotos.get(path);
  if (existing?.token === token) return existing.task;
  const task = (async () => {
    await confirmPrivate(token);
    if (githubToken !== token) return;
    try {
      await githubRequest(token, path, {
        method:'PUT',
        body:{message:'Save progress photo',content:row.photo.split(',')[1]}
      });
    } catch (error) {
      if (![409,422].includes(error.status)) throw error;
      await githubRequest(token, path);
    }
  })();
  pendingPhotos.set(path,{token,task});
  try { await task; }
  finally { if (pendingPhotos.get(path)?.task === task) pendingPhotos.delete(path); }
}

async function refreshGallery(token) {
  const load = ++galleryLoad;
  await confirmPrivate(token);
  let files;
  try { files = await githubRequest(token,'/contents/photos'); }
  catch (error) {
    if (error.status !== 404) throw error;
    files = [];
  }
  if (token !== githubToken || load !== galleryLoad) return;
  gallery.replaceChildren();
  const photos = files.filter(file => file.type === 'file' && /^\d{4}-\d{2}-\d{2}_[a-z0-9-]+\.jpg$/i.test(file.name))
    .sort((a,b) => b.name.localeCompare(a.name));
  for (const file of photos) {
    const tile = document.createElement('article');
    const date = document.createElement('strong');
    date.textContent = dateFormat.format(new Date(file.name.slice(0,10)));
    const show = document.createElement('button');
    show.className = 'secondary';
    show.textContent = 'نمایش عکس';
    show.onclick = async () => {
      show.disabled = true;
      try {
        await confirmPrivate(token);
        if (token !== githubToken || !tile.isConnected) return;
        const blob = await githubRequest(token,'/contents/photos/' + encodeURIComponent(file.name),{raw:true});
        if (token !== githubToken || !tile.isConnected) return;
        const img = document.createElement('img');
        img.alt = 'عکس پیشرفت';
        const url = URL.createObjectURL(blob);
        img.onload = img.onerror = () => URL.revokeObjectURL(url);
        img.src = url;
        show.replaceWith(img);
      } catch {
        if (token === githubToken) githubStatus.textContent = 'عکس باز نشد. دسترسی GitHub را بررسی کن.';
      } finally { show.disabled = false; }
    };
    tile.append(date,document.createElement('br'),show);
    gallery.append(tile);
  }
  githubStatus.textContent = photos.length ? fa.format(photos.length) + ' عکس در مخزن خصوصی' : 'هنوز عکسی در مخزن خصوصی ذخیره نشده است.';
}

connectForm.onsubmit = async event => {
  event.preventDefault();
  const button = connectForm.querySelector('button');
  const token = connectForm.elements.token.value.trim();
  connectForm.reset();
  button.disabled = true;
  try {
    await confirmPrivate(token);
    githubToken = token;
    await refreshGallery(token);
    connectForm.hidden = true;
    byId('github-actions').hidden = false;
  } catch {
    githubToken = '';
    githubStatus.textContent = 'اتصال برقرار نشد. اعتبار توکن، مخزن انتخابی و دسترسی Contents را بررسی کن.';
  } finally { button.disabled = false; }
};

byId('github-disconnect').onclick = () => {
  githubToken = '';
  galleryLoad++;
  gallery.replaceChildren();
  githubStatus.textContent = 'اتصال قطع شد.';
  byId('github-actions').hidden = true;
  connectForm.hidden = false;
};

byId('github-refresh').onclick = async () => {
  const token = githubToken;
  try { await refreshGallery(token); }
  catch { if (token === githubToken) githubStatus.textContent = 'دریافت فهرست عکس‌ها انجام نشد.'; }
};

byId('github-sync').onclick = async event => {
  const token = githubToken;
  const button = event.currentTarget;
  button.disabled = true;
  const photos = records.filter(row => row.photo);
  let failed = 0;
  try {
    for (const row of photos) {
      if (token !== githubToken) return;
      try { await uploadPhoto(token,row); }
      catch { failed++; }
    }
    await refreshGallery(token);
    if (token === githubToken) githubStatus.textContent = failed
      ? 'ذخیرهٔ ' + fa.format(failed) + ' عکس انجام نشد. عکس‌ها در همین مرورگر موجودند و می‌توانی دوباره تلاش کنی.'
      : 'عکس‌های این مرورگر در GitHub ذخیره شدند (' + fa.format(photos.length) + ' عکس).';
  } catch {
    if (token === githubToken) githubStatus.textContent = 'بررسی عکس‌ها در GitHub انجام نشد.';
  } finally { button.disabled = false; }
};

document.addEventListener('progress-photo-saved',async event => {
  const token = githubToken;
  if (!token) {
    githubStatus.textContent = 'عکس در همین مرورگر ذخیره شد. برای ذخیره در GitHub، اتصال را فعال کن.';
    return;
  }
  try {
    await uploadPhoto(token,event.detail);
    if (token === githubToken) await refreshGallery(token);
  } catch {
    if (token === githubToken) githubStatus.textContent = 'ذخیره در GitHub انجام نشد. عکس در همین مرورگر موجود است و می‌توانی دوباره تلاش کنی.';
  }
});
