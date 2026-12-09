(() => {
  const byId = id => document.getElementById(id);
  const issue = byId('issue'), link = byId('edit-link'), status = byId('status');
  byId('issue-form').addEventListener('submit', async event => {
    event.preventDefault();
    issue.disabled = true;
    byId('result').hidden = true;
    status.textContent = '正在开单…';
    try {
      const response = await fetch('/api/orders', {method:'POST',
        headers:{Authorization:'Bearer ' + byId('secret').value.trim()}});
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      link.value = new URL(result.editPath, location.origin).href;
      byId('open-editor').href = link.value;
      byId('result').hidden = false;
      issue.textContent = '再开一张制作单';
      status.textContent = '请保留这条制作链接，仅发给本单买家。';
    } catch (error) { status.textContent = error.message || '开单失败，请重试。'; }
    finally { issue.disabled = false; }
  });
  byId('copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(link.value);
      status.textContent = '制作链接已复制。';
    } catch { link.focus(); link.select(); status.textContent = '请复制选中的制作链接。'; }
  });
})();
