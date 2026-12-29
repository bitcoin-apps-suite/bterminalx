addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); window.installOffer = e; });
addEventListener('appinstalled', () => { window.installOffer = null; window.installed = true; dispatchEvent(new Event('app-installed')); });
try { document.documentElement.classList.toggle('light', localStorage.getItem('bterminalx-theme') === 'light'); } catch { /* dark */ }
