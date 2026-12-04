'use strict';
const byId = name => document.getElementById(name);
const form = byId('form');
const status = byId('status');
const labels = {weight:'وزن', waist:'دور کمر', fat:'چربی', calories:'کالری', protein:'پروتئین'};
const habits = {addedSugar:'قند افزوده', artificialSweetener:'شیرین‌کنندهٔ مصنوعی', junkFood:'جانک‌فود'};
const habitValues = new Map([['yes','مصرف کردم'],['no','مصرف نکردم']]);
const limits = {weight:500, waist:350, fat:80, calories:12000, protein:600};
const fa = new Intl.NumberFormat('fa-IR', {maximumFractionDigits:2});
const dateFormat = new Intl.DateTimeFormat('fa-IR', {dateStyle:'medium',timeZone:'UTC'});
const today = new Date();
const localDay = new Date(today - today.getTimezoneOffset()*60000).toISOString().slice(0,10);
form.elements.day.value = localDay;
let records = [];
const db = new Promise((resolve,reject) => {
  const request = indexedDB.open('fitness-progress',1);
  request.onupgradeneeded = () => request.result.createObjectStore('records',{keyPath:'id'});
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
async function transact(mode, operation) {
  const connection = await db;
  return new Promise((resolve,reject) => {
    const transaction = connection.transaction('records',mode);
    const request = operation(transaction.objectStore('records'));
    transaction.oncomplete = () => resolve(request?.result);
    transaction.onabort = () => reject(transaction.error);
    transaction.onerror = () => reject(transaction.error);
  });
}
function report(error) {
  status.textContent = error?.messageFa || 'ذخیره یا خواندن داده انجام نشد. فضای مرورگر یا فایل را بررسی کن.';
}
function readPhoto(file) {
  if (!file?.size) return Promise.resolve('');
  if (file.size > 25*1024*1024) return Promise.reject({messageFa:'حجم عکس باید کمتر از ۲۵ مگابایت باشد.'});
  return new Promise((resolve,reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        const ratio = Math.min(1,1400/Math.max(img.width,img.height));
        canvas.width = Math.max(1,Math.round(img.width*ratio));
        canvas.height = Math.max(1,Math.round(img.height*ratio));
        canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
        resolve(canvas.toDataURL('image/jpeg',.84));
      } catch (error) { reject(error); }
      finally { URL.revokeObjectURL(url); }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject({messageFa:'عکس باز نشد. یک فایل JPEG یا PNG انتخاب کن.'});
    };
    img.src = url;
  });
}
function draw(weights) {
  const canvas = byId('chart');
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0,0,800,230);
  if (!weights.length) {
    ctx.fillStyle = '#c0d0c8';
    ctx.font = '26px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('با اولین ثبت وزن، نمودار فعال می‌شود.',400,120);
    return;
  }
  const values = weights.map(row => row.weight);
  const low = Math.min(...values)-.5;
  const high = Math.max(...values)+.5;
  const first = Date.parse(weights[0].day);
  const span = Date.parse(weights.at(-1).day)-first;
  const points = weights.map(row => [
    span ? 50+700*(Date.parse(row.day)-first)/span : 400,
    188-142*(row.weight-low)/(high-low)
  ]);
  ctx.strokeStyle = '#c7f68b';
  ctx.lineWidth = 3;
  ctx.beginPath();
  points.forEach(([x,y],i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
  ctx.stroke();
  ctx.fillStyle = '#c7f68b';
  points.forEach(([x,y]) => {ctx.beginPath();ctx.arc(x,y,4,0,Math.PI*2);ctx.fill();});
  ctx.font = '20px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(fa.format(values.at(-1))+' کیلوگرم', Math.min(700,Math.max(100,points.at(-1)[0])), 28);
}
async function render() {
  records = (await transact('readonly',store => store.getAll())).sort((a,b) => a.day.localeCompare(b.day));
  const weights = records.filter(row => row.weight);
  const waists = records.filter(row => row.waist);
  const last = weights.at(-1);
  const recent = last ? weights.filter(row => Date.parse(last.day)-Date.parse(row.day)<7*86400000) : [];
  const daily = [...new Map(recent.map(row => [row.day,row.weight])).values()];
  byId('summary').textContent = [
    last && 'آخرین وزن '+fa.format(last.weight)+' کیلوگرم',
    daily.length && 'میانگین ۷ روز منتهی به آخرین ثبت '+fa.format(daily.reduce((a,b)=>a+b,0)/daily.length)+' کیلوگرم ('+fa.format(daily.length)+' روز ثبت)',
    waists.length && 'آخرین دور کمر '+fa.format(waists.at(-1).waist)+' سانتی‌متر',
    waists.length>1 && 'تغییر دور کمر از اولین ثبت '+fa.format(waists.at(-1).waist-waists[0].waist)+' سانتی‌متر'
  ].filter(Boolean).join(' • ') || 'هنوز اندازه‌گیری ثبت نشده است.';
  draw(weights);
  const list = byId('entries');
  list.replaceChildren();
  for (const row of records.slice().reverse()) {
    const article = document.createElement('article');
    const heading = document.createElement('strong');
    heading.textContent = dateFormat.format(new Date(row.day));
    const details = document.createElement('p');
    details.textContent = [
      ...Object.keys(labels).filter(key => row[key]).map(key => labels[key]+' '+fa.format(row[key])),
      ...Object.keys(habits).filter(key => habitValues.has(row[key])).map(key => habits[key]+' ⁝ '+habitValues.get(row[key]))
    ].join(' • ');
    const note = document.createElement('p');
    note.textContent = row.note;
    article.append(heading,details,note);
    if (row.photo) {
      const img = document.createElement('img');
      img.alt = 'عکس پیشرفت';
      img.loading = 'lazy';
      img.src = row.photo;
      article.append(img);
    }
    const remove = document.createElement('button');
    remove.className = 'secondary';
    remove.textContent = 'حذف ثبت';
    remove.onclick = async () => {
      if (!confirm('این ثبت از این مرورگر حذف شود؟ نسخهٔ احتمالی عکس در GitHub باقی می‌ماند.')) return;
      try {await transact('readwrite',store => store.delete(row.id));await render();}
      catch (error) {report(error);}
    };
    article.append(remove);
    list.append(article);
  }
}
form.onsubmit = async event => {
  event.preventDefault();
  const button = form.querySelector('button');
  button.disabled = true;
  try {
    const data = new FormData(form);
    const row = {id:crypto.randomUUID(),day:data.get('day'),note:data.get('note').trim(),photo:await readPhoto(data.get('photo'))};
    for (const key of Object.keys(labels)) if (data.get(key)) row[key] = Number(data.get(key));
    for (const key of Object.keys(habits)) {
      if (habitValues.has(data.get(key))) row[key] = data.get(key);
    }
    if (!row.note && !row.photo && !Object.keys(labels).some(key => row[key]) &&
        !Object.keys(habits).some(key => row[key])) {
      throw {messageFa:'حداقل یک اندازه‌گیری، عکس، یادداشت یا وضعیت مصرف را وارد کن.'};
    }
    await transact('readwrite',store => store.add(row));
    form.reset();
    form.elements.day.value = localDay;
    await render();
    status.textContent = 'ثبت ذخیره شد.';
    if (row.photo) document.dispatchEvent(new CustomEvent('progress-photo-saved',{detail:row}));
  } catch (error) {report(error);}
  finally {button.disabled = false;}
};
byId('export').onclick = () => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify({version:1,records})],{type:'application/json'}));
  link.download = 'fitness-progress-'+localDay+'.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href),1000);
};
byId('restore').onclick = () => byId('import').click();
byId('import').onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    const backup = JSON.parse(await file.text());
    if (backup.version !== 1 || !Array.isArray(backup.records)) throw Error();
    const imported = backup.records.map(row => {
      if (!row || typeof row.id !== 'string' || !row.id ||
          typeof row.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(row.day) ||
          new Date(row.day).toISOString().slice(0,10)!==row.day ||
          typeof row.note !== 'string' || row.note.length>2000 ||
          typeof row.photo !== 'string' || (row.photo && !/^data:image\/jpeg;base64,[a-z0-9+/=]+$/i.test(row.photo))) throw Error();
      const entry = {id:row.id,day:row.day,note:row.note,photo:row.photo};
      for (const key of Object.keys(labels)) {
        if (row[key] === undefined) continue;
        if (!Number.isFinite(row[key]) || row[key]<1 || row[key]>limits[key]) throw Error();
        entry[key] = row[key];
      }
      for (const key of Object.keys(habits)) {
        if (row[key] === undefined) continue;
        if (!habitValues.has(row[key])) throw Error();
        entry[key] = row[key];
      }
      return entry;
    });
    let count = 0;
    await transact('readwrite',store => {
      for (const entry of imported) {
        const request = store.get(entry.id);
        request.onsuccess = () => {
          if (request.result) return;
          store.add(entry);
          count++;
        };
      }
    });
    await render();
    status.textContent = fa.format(count)+' ثبت تازه وارد شد.';
  } catch {report({messageFa:'وارد کردن پشتیبان انجام نشد. فایل معتبر همین صفحه را انتخاب کن.'});}
  finally {event.target.value = '';}
};
render().catch(report);
