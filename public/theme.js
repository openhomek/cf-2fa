// Initialize the non-sensitive preference before CSS paints. No credentials are stored here.
try {
 const choice=localStorage.getItem('cf2fa-theme');
 const dark=choice==='dark'||(choice!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches);
 document.documentElement.dataset.theme=dark?'dark':'light';
 document.querySelector('meta[name="theme-color"]')?.setAttribute('content',dark?'#101916':'#f5f6f3');
} catch {}
