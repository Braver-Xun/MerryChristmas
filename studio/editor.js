(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const form = byId('editor');
  const fields = ['recipient', 'sender', 'message'].map(byId);
  const picker = byId('photos');
  const dialog = byId('preview-dialog');
  const token = new URLSearchParams(location.hash.slice(1)).get('key');
  const themes = window.NOEL_THEMES;
  const photoLimit = 400 * 1024;
  const minPhotos = 3, maxPhotos = 12;
  let order = null, photos = [], busy = false, dirty = false, conflict = false;
  let deadlineTimer, previewConfig;
  let clockOffset = 0;

  function notice(message = '', error = false) {
    byId('notice').textContent = message;
    byId('notice').classList.toggle('error', error);
  }
  function photoStatus(message = '', error = false) {
    byId('photo-status').textContent = message;
    byId('photo-status').classList.toggle('error', error);
  }
  function displayDate(value) {
    return new Date(value).toLocaleString('zh-CN', {year:'numeric', month:'long', day:'numeric', hour:'2-digit', minute:'2-digit'});
  }
  function readable() {
    return order && !order.revoked && (!order.expiresAt || Date.now() + clockOffset < new Date(order.expiresAt).getTime());
  }
  function editable() {
    return readable() && order.editable && (!order.editUntil || Date.now() + clockOffset < new Date(order.editUntil).getTime());
  }
  function shareURL() {
    const url = new URL('/', location.origin);
    url.searchParams.set('card', order.viewToken);
    return url.href;
  }
  async function request(method, body) {
    const headers = {Authorization:'Bearer ' + token};
    if (body) headers['Content-Type'] = 'application/json';
    let result;
    try {
      result = await fetch('/api/editor', {method,headers,cache:'no-store',body:body ? JSON.stringify(body) : undefined});
    } catch {
      throw new Error('网络暂时无法连接。请检查网络后重试。');
    }
    const serverTime = Date.parse(result.headers.get('Date'));
    if (Number.isFinite(serverTime)) clockOffset = serverTime - Date.now();
    if (result.status === 204) return null;
    const data = await result.json().catch(() => null);
    if (!result.ok || !data) {
      const err = new Error(data?.error || '暂时无法读取贺卡，请稍后重试。');
      err.status = result.status;
      throw err;
    }
    return data;
  }
  for (const [key, theme] of Object.entries(themes)) {
    const label = document.createElement('label');
    label.className = 'swatch';
    const radio = document.createElement('input');
    radio.type = 'radio'; radio.name = 'theme'; radio.value = key;
    const text = document.createElement('span');
    text.textContent = theme.name;
    text.style.setProperty('--sample', theme.light);
    label.append(radio, text); byId('theme-choices').append(label);
  }
  function updateControls() {
    const canEdit = Boolean(editable());
    fields.forEach(field => {field.readOnly = !canEdit || busy;});
    form.querySelectorAll('[name=theme]').forEach(radio => {radio.disabled = !canEdit || busy;});
    byId('choose-photos').disabled = !canEdit || busy || photos.length >= maxPhotos;
    picker.disabled = !canEdit || busy;
    byId('preview').disabled = !readable() || busy;
    byId('publish').disabled = !canEdit || busy || conflict;
    byId('reload-order').disabled = busy;
    byId('revoke').disabled = busy;
    byId('confirm-revoke').disabled = busy;
    byId('publish').textContent = order?.publishedAt ? '更新贺卡' : '发布贺卡';
    const showLink = Boolean(readable() && order.viewToken);
    byId('sharing').hidden = !showLink;
    byId('management').hidden = !showLink;
    byId('share-url').value = showLink ? shareURL() : '';
    byId('photo-list').querySelectorAll('button').forEach(button => {
      const index = Number(button.closest('li').dataset.index);
      button.disabled = !canEdit || busy || (button.dataset.action === 'earlier' && index === 0) ||
        (button.dataset.action === 'later' && index === photos.length - 1);
    });
  }
  function refreshDates() {
    clearTimeout(deadlineTimer);
    if (!order) return;
    let state;
    if (!readable()) state = order.revoked ? '这张贺卡已撤下。' : '这张贺卡已到期。';
    else if (!order.publishedAt) state = '填好来信，选几张照片，再亲手寄给对方。';
    else if (editable()) state = '已发布，可修改至 ' + displayDate(order.editUntil) + '。';
    else state = '修改期已结束。你仍可复制收礼链接或撤下贺卡。';
    byId('order-status').textContent = state;
    byId('terms').textContent = order.expiresAt ? '收礼链接有效至 ' + displayDate(order.expiresAt) + '。有效期内可保存圣诞树小视频。' :
      '首次发布后 7 天内可修改，收礼链接有效 1 年。有效期内可随时保存圣诞树小视频。请妥善保管你的制作链接。';
    form.hidden = !readable();
    if (!readable()) closePreview();
    updateControls();
    const now = Date.now() + clockOffset;
    const dates = [order.editUntil, order.expiresAt].filter(Boolean).map(value => new Date(value).getTime()).filter(value => value > now);
    if (dates.length) deadlineTimer = setTimeout(refreshDates, Math.min(2147483647, Math.min(...dates) - now + 50));
  }
  function releasePhotos() {
    for (const photo of photos) if (photo.blob) URL.revokeObjectURL(photo.src);
    photos = [];
  }
  function renderPhotos() {
    const list = byId('photo-list');
    list.replaceChildren();
    photos.forEach((photo, i) => {
      const li = document.createElement('li');
      li.dataset.index = String(i);
      const print = document.createElement('figure');
      print.className = 'photo-print';
      const img = new Image(); img.src = photo.src; img.alt = '第 ' + (i + 1) + ' 张照片';
      print.append(img);
      const tools = document.createElement('div'); tools.className = 'photo-tools';
      for (const [action, symbol, label] of [['earlier','←','前移'],['later','→','后移'],['remove','×','移除']]) {
        const button = document.createElement('button');
        button.type = 'button'; button.dataset.action = action; button.textContent = symbol;
        button.setAttribute('aria-label', label + '第 ' + (i + 1) + ' 张照片'); tools.append(button);
      }
      li.append(print, tools); list.append(li);
    });
    byId('photo-count').textContent = photos.length + ' / ' + maxPhotos;
    updateControls();
  }
  function applyOrder(data) {
    order = data; dirty = false; conflict = false;
    const config = order.config;
    fields.forEach(field => {field.value = config?.[field.id] || '';});
    form.elements.theme.value = config?.theme || 'midnight';
    releasePhotos();
    photos = (config?.photos || []).map(p => ({id:p.id, src:p.src, alt:p.alt}));
    byId('reload-order').hidden = true;
    byId('revoke-panel').hidden = true;
    byId('copy-status').textContent = '';
    refreshDates(); renderPhotos(); photoStatus();
  }
  async function loadOrder() {
    if (!token) {
      byId('order-status').textContent = '请打开卖家发给你的完整制作链接。';
      return;
    }
    busy = true; updateControls(); notice();
    try {
      applyOrder(await request('GET'));
    } catch (err) {
      if (!order || [401,403,404,410].includes(err.status)) {
        releasePhotos(); order = null; dirty = false; form.hidden = true;
        byId('order-status').textContent = '暂时无法打开这份订单。';
      }
      notice(err.message, true); byId('reload-order').hidden = false;
    } finally {busy = false; updateControls();}
  }
  byId('reload-order').addEventListener('click', () => {
    if (!dirty || window.confirm('重新读取会替换本页尚未发布的修改。继续读取吗？')) loadOrder();
  });
  form.addEventListener('input', event => {if (event.target !== picker) dirty = true;});
  window.addEventListener('beforeunload', event => {
    if (dirty) {event.preventDefault(); event.returnValue = '';}
  });
  byId('photo-list').addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || button.disabled || busy || !editable()) return;
    const index = Number(button.closest('li').dataset.index);
    if (button.dataset.action === 'remove') {
      const [removed] = photos.splice(index, 1);
      if (removed.blob) URL.revokeObjectURL(removed.src);
    } else {
      const to = index + (button.dataset.action === 'earlier' ? -1 : 1);
      [photos[index], photos[to]] = [photos[to], photos[index]];
    }
    dirty = true; photoStatus(); renderPhotos();
  });
  async function preparePhoto(file) {
    if (!/image\/(jpeg|pjpeg|png|webp|heic|heif|avif|gif|bmp)$/i.test(file.type) &&
        !(!file.type && /\.(jpe?g|png|webp|heic|heif|avif|gif|bmp)$/i.test(file.name))) {
      throw new Error('请选择相册中的照片，支持 JPG、PNG、WebP 等格式。');
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    try {
      await new Promise((resolve, reject) => {img.onload = resolve; img.onerror = reject; img.src = url;});
    } catch {
      throw new Error('这张图片无法读取。请从相册导出为 JPG 后重试。');
    } finally {URL.revokeObjectURL(url);}
    const canvas = document.createElement('canvas');
    const ratio = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    canvas.width = Math.max(1, Math.round(img.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * ratio));
    try {
      for (let pass = 0; pass < 8; pass++) {
        const ctx = canvas.getContext('2d', {alpha:false});
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', pass === 0 ? .86 : .79));
        if (!blob || blob.type !== 'image/jpeg') break;
        if (blob.size <= photoLimit) return {src:URL.createObjectURL(blob), blob};
        canvas.width = Math.max(1, Math.round(canvas.width * .8));
        canvas.height = Math.max(1, Math.round(canvas.height * .8));
      }
      throw new Error('这张照片处理失败。请选一张较小的照片再试。');
    } finally {canvas.width = canvas.height = 1;}
  }
  async function addFiles(files) {
    if (busy || !editable() || !files.length) return;
    if (photos.length + files.length > maxPhotos) {
      photoStatus('还可添加 ' + (maxPhotos - photos.length) + ' 张照片，请重新选择。', true); return;
    }
    const added = [];
    busy = true; updateControls();
    try {
      for (const [i, file] of files.entries()) {
        photoStatus('正在处理第 ' + (i + 1) + ' 张，共 ' + files.length + ' 张…');
        added.push(await preparePhoto(file));
      }
      photos.push(...added); dirty = true; photoStatus(); renderPhotos();
    } catch (err) {
      added.forEach(p => URL.revokeObjectURL(p.src)); photoStatus(err.message || '图片处理失败，请重新选择。', true);
    } finally {busy = false; updateControls();}
  }
  byId('choose-photos').addEventListener('click', () => picker.click());
  picker.addEventListener('change', () => {const files = Array.from(picker.files); picker.value = ''; addFiles(files);});
  const dropArea = byId('choose-photos');
  dropArea.addEventListener('dragover', e => {e.preventDefault();});
  dropArea.addEventListener('drop', e => {e.preventDefault(); addFiles(Array.from(e.dataTransfer.files));});
  function readDraft(minimum = minPhotos) {
    notice();
    const data = {};
    for (const field of fields) {
      data[field.id] = field.value.trim();
      if (!data[field.id]) {
        field.focus(); notice('请填写' + ({recipient:'收件人昵称',sender:'署名',message:'祝福语'}[field.id]) + '。', true);
        return null;
      }
    }
    if (photos.length < minimum) {
      byId('choose-photos').focus();
      photoStatus('还需添加 ' + (minimum - photos.length) + ' 张照片。', true);
      return null;
    }
    data.theme = form.elements.theme.value;
    return data;
  }
  byId('preview').addEventListener('click', () => {
    // Existing published cards with one or two photos can still be previewed.
    const previewMinimum = order?.config ? Math.min(minPhotos, order.config.photos.length) : minPhotos;
    const data = readDraft(previewMinimum); if (!data) return;
    previewConfig = {...data, photos:photos.map((p,i) => ({src:p.src, alt:p.alt || '第 ' + (i+1) + ' 张照片'}))};
    const frame = document.createElement('iframe');
    frame.id = 'preview-frame'; frame.title = '预览圣诞贺卡'; frame.src = '/?preview=1'; frame.referrerPolicy = 'no-referrer';
    byId('preview-host').replaceChildren(frame);
    if (dialog.showModal) dialog.showModal(); else dialog.setAttribute('open', '');
    document.body.style.overflow = 'hidden';
    byId('close-preview').focus();
  });
  window.addEventListener('message', event => {
    const frame = byId('preview-frame');
    if (event.origin === location.origin && frame && event.source === frame.contentWindow &&
        event.data?.type === 'noel-preview-ready' && previewConfig) {
      frame.contentWindow.postMessage({type:'noel-preview-config', config:previewConfig}, location.origin);
    }
  });
  function closePreview() {
    if (!dialog.open) return;
    if (dialog.close) dialog.close(); else dialog.removeAttribute('open');
    byId('preview-host').replaceChildren(); previewConfig = null;
    document.body.style.overflow = ''; byId('preview').focus();
  }
  byId('close-preview').addEventListener('click', closePreview);
  dialog.addEventListener('cancel', e => {e.preventDefault(); closePreview();});
  function base64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.slice(reader.result.indexOf(',') + 1));
      reader.onerror = () => reject(new Error('读取照片失败，请重新添加后发布。'));
      reader.readAsDataURL(blob);
    });
  }
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || !editable() || conflict) return;
    const data = readDraft(); if (!data) return;
    busy = true; updateControls(); notice('正在上传并发布贺卡…');
    try {
      data.revision = order.revision;
      data.photos = await Promise.all(photos.map(async p => p.id ? {id:p.id} : {data:await base64(p.blob)}));
      applyOrder(await request('PUT', data));
      notice('已发布，可复制上方收礼链接。');
      byId('sharing').scrollIntoView({block:'start'}); byId('copy-link').focus({preventScroll:true});
    } catch (err) {
      if (err.status === 409) {conflict = true; byId('reload-order').hidden = false;}
      if (err.status === 410 || err.status === 403) {byId('reload-order').hidden = false; refreshDates();}
      notice(err.message, true);
    } finally {busy = false; updateControls();}
  });
  byId('copy-link').addEventListener('click', async () => {
    if (!readable() || !order.viewToken) return;
    const input = byId('share-url');
    let copied = false;
    try {await navigator.clipboard.writeText(input.value); copied = true;} catch {
      input.focus(); input.select(); input.setSelectionRange(0,input.value.length);
      try {copied = document.execCommand('copy');} catch { /* The address stays selected for manual copy. */ }
    }
    byId('copy-status').textContent = copied ? '已复制，可去微信粘贴发送。' : '请长按选中的地址，复制后发给对方。';
  });
  byId('revoke').addEventListener('click', () => {byId('revoke-panel').hidden = false; byId('cancel-revoke').focus();});
  byId('cancel-revoke').addEventListener('click', () => {byId('revoke-panel').hidden = true; byId('revoke').focus();});
  byId('confirm-revoke').addEventListener('click', async () => {
    if (busy) return;
    busy = true; updateControls();
    try {
      await request('DELETE');
      applyOrder({...order,config:null,editable:false,viewToken:null,revoked:true});
      notice('已撤下，收礼链接已失效。'); byId('notice').focus();
    } catch (err) {notice(err.message, true);}
    finally {busy = false; updateControls();}
  });
  loadOrder();
})();
