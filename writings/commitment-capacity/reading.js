(() => {
  const bar = document.getElementById('prog');
  function update() {
    const distance = document.documentElement.scrollHeight - innerHeight;
    bar.style.width = `${distance > 0 ? Math.min(100, scrollY / distance * 100) : 100}%`;
  }
  addEventListener('scroll', update, { passive: true });
  addEventListener('resize', update);
  update();
})();
