const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const START = [11, 13.4, 16, 18.2]; // เวลาที่ชาแต่ละกาเริ่มเด่น

export const ui = {
  tea: 0,
  sync(hour, asleep, k) {
    const h = Math.floor(hour), m = Math.floor(((hour - h) * 60) / 5) * 5;
    $('#time').textContent = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')} น.`;
    $('#count').textContent = asleep === 0 ? 'ตื่นกันทั้งสวน' : `หลับอยู่ ${asleep} ตัว`;
    const a = Math.PI * (1 - (hour - 6) / 16);
    $('#orb').setAttribute('cx', 32 + Math.cos(a) * 28); $('#orb').setAttribute('cy', 32 - Math.sin(a) * 28);
    const dusk = hour > 17.75;
    if (dusk !== document.body.classList.contains('dusk')) {
      document.body.classList.toggle('dusk', dusk); $('meta[name=theme-color]').content = dusk ? '#1d2450' : '#ead2a6';
    }
    document.body.classList.toggle('past', k > 0.35);
    let i = 0; START.forEach((s, j) => { if (hour >= s) i = j; });
    if (i !== this.tea) {
      this.tea = i;
      $$('#teas li').forEach((l, j) => { l.classList.toggle('on', j === i); $('button', l).setAttribute('aria-expanded', j === i); });
    }
    // ผ้าบางขยับตามตัวหนังสือที่เห็นอยู่จริง
    let best = null, bo = 0;
    for (const c of $$('main .copy')) {
      const r = c.getBoundingClientRect(), v = Math.max(0, Math.min(innerHeight, r.bottom) - Math.max(0, r.top)) / Math.min(innerHeight, r.height);
      if (v > bo) { bo = v; best = r; }
    }
    const s = $('#veil').style, o = bo > 0.12 ? Math.min(1, bo * 1.3) : 0;
    if (best) {
      s.setProperty('--vw', best.width * 0.95 + 'px'); s.setProperty('--vh', best.height * 0.78 + 60 + 'px');
      s.setProperty('--vt', best.top + 'px');
      s.setProperty('--vx', ((best.left + best.width * 0.46) / innerWidth) * 100 + '%');
      s.setProperty('--vy', ((best.top + best.height / 2) / innerHeight) * 100 + '%');
    }
    $('#veil i:first-child').style.setProperty('--o', dusk ? 0 : o); $('#veil i:last-child').style.setProperty('--o', dusk ? o : 0);
  },
};

export function initUI() {
  $$('#teas li').forEach((l, j) => $('button', l).addEventListener('click', () => {
    const r = $('#tea').getBoundingClientRect(), t = (START[j] + 0.35 - 11) / 8.2;
    scrollTo({ top: r.top + scrollY + (r.height - innerHeight) * t });
  }));
  const d = $('#booking'), f = $('form', d), done = $('.done', d), err = $('.err', d), date = f.elements.date;
  const iso = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  $$('[data-book]').forEach((b) => b.addEventListener('click', () => {
    f.hidden = false; done.hidden = true; err.textContent = '';
    const t = new Date(); date.min = iso(t);
    if (!date.value) { t.setDate(t.getDate() + 1); if (t.getDay() === 1) t.setDate(t.getDate() + 1); date.value = iso(t); }
    d.showModal();
  }));
  const close = () => d.close();
  $('.x', d).addEventListener('click', close); $('.done .book', d).addEventListener('click', close);
  d.addEventListener('click', (e) => { if (e.target === d) close(); });
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    const n = f.elements.name, bad = (el, m) => { err.textContent = m; el.setAttribute('aria-invalid', 'true'); el.focus(); };
    [n, date].forEach((x) => x.removeAttribute('aria-invalid'));
    if (!n.value.trim()) return bad(n, 'ใส่ชื่อไว้ให้เราเรียกด้วยนะ');
    if (!date.value || date.value < date.min) return bad(date, 'เลือกวันนี้หรือวันถัดไป');
    const dt = new Date(date.value + 'T12:00');
    if (dt.getDay() === 1) return bad(date, 'วันจันทร์ร้านปิด เลือกวันอื่นได้เลย');
    $('h2', done).textContent = `เก็บโต๊ะไว้ให้คุณ${n.value.trim()}แล้ว`;
    $('p', done).textContent = `${dt.toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long' })} ${f.elements.slot.value} สำหรับ ${f.elements.n.value}`;
    f.hidden = true; done.hidden = false; done.focus();
  });
}
