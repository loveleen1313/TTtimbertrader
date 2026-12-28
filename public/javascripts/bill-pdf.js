// Makes the PDF of a receipt or bill inside the phone's browser (used by bill-whatsapp.js on phones;
// computers use the helper program). The same page is opened hidden at paper width, turned into a
// picture (so Hindi looks right on every phone) and put on A4 pages.
(function () {
  const PAGE = { w: 595.28, h: 841.89, margin: 22 };   // A4 in points

  const loaded = (target, what) => new Promise((ok, no) => { target.onload = () => ok(); target.onerror = () => no(new Error(what)); });
  const bytes = s => Uint8Array.from(s, c => c.charCodeAt(0) & 255);

  async function pictures(look, path) {
    const f = document.createElement('iframe');
    f.setAttribute('aria-hidden', 'true'); f.tabIndex = -1;
    f.style.cssText = 'position:fixed;left:-3000px;top:0;width:900px;height:1300px;border:0;visibility:visible';
    f.src = (path || location.pathname) + '?pdf=1&o=' + encodeURIComponent(look || 'x');
    const ready = loaded(f, 'The receipt could not be opened.');
    document.body.append(f);
    try {
      await ready;
      const d = f.contentDocument, w = f.contentWindow, paper = d && d.querySelector('.receipt');
      if (!paper) throw new Error('The receipt could not be opened. Please log in again.');
      const page = w.ttPaper.screen();   // as wide as on paper, so a short bill fills the page here too (bill-paper.js)
      const css = d.createElement('style');
      // Letter spacing breaks joined Hindi letters in the picture. html2canvas measures text with a 1px image:
      // a page rule like img{width:70px} would move all the text up.
      css.textContent = 'body{padding:0!important;margin:0!important;background:#fff!important}' + page.css + '.receipt *{letter-spacing:0!important}' +
        'img[width="1"]{width:1px!important;height:1px!important;margin:0!important}';
      d.head.append(css);
      const s = d.createElement('script'); s.src = '/javascripts/html2canvas-1.4.1.min.js';
      const lib = loaded(s, 'Please check the internet and try again.'); d.head.append(s); await lib;
      if (d.fonts && d.fonts.ready) await d.fonts.ready;
      const box = paper.getBoundingClientRect();
      const scale = Math.min(2, Math.sqrt(15e6 / (box.width * box.height)));   // iPhones refuse bigger pictures
      const canvas = await w.html2canvas(paper, { scale, backgroundColor: '#ffffff', logging: false, useCORS: true });
      // where a long receipt may be cut: after a table row or a block, never through one
      const cuts = [...paper.querySelectorAll('tr, .info, .legend, .flex')].map(e => Math.round((e.getBoundingClientRect().bottom - box.top) * scale)).sort((a, b) => a - b);
      const images = [];                       // before the hidden page is closed: its picture goes with it
      for (const [a, b] of pagesOf(canvas, cuts)) images.push(await jpeg(canvas, a, b));
      return images;
    } finally { f.remove(); }
  }

  // Cut the picture into A4 pages
  function pagesOf(canvas, cuts) {
    const full = Math.floor(canvas.width * (PAGE.h - 2 * PAGE.margin) / (PAGE.w - 2 * PAGE.margin));
    if (canvas.height <= full * 1.2) return [[0, canvas.height]];               // a little too long: made smaller instead
    const out = [];
    for (let top = 0; top < canvas.height;) {
      let end = Math.min(canvas.height, top + full);
      if (end < canvas.height) { const c = cuts.filter(y => y > top + full * 0.4 && y <= end).pop(); if (c) end = c; }
      out.push([top, end]); top = end;
    }
    return out;
  }

  async function jpeg(canvas, top, end) {
    const c = document.createElement('canvas'); c.width = canvas.width; c.height = end - top;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(canvas, 0, -top);
    // never share an empty page: something dark must be on it, and not everything
    const px = x.getImageData(0, 0, c.width, Math.min(c.height, 700)).data; let dark = 0, all = 0;
    for (let i = 0; i < px.length; i += 64) { all++; if (px[i] < 150) dark++; }
    if (dark < 20 || dark > all * 0.6) throw new Error('This phone could not make the PDF. Please use a computer.');
    const b = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.88));
    if (!b) throw new Error('This phone could not make the PDF.');
    return { data: new Uint8Array(await b.arrayBuffer()), w: c.width, h: c.height };
  }

  // A small PDF with one picture on each page
  function pdf(images) {
    const parts = [], at = []; let size = 0;
    const put = p => { const b = typeof p === 'string' ? bytes(p) : p; parts.push(b); size += b.length; };
    const obj = (n, ...body) => { at[n] = size; put(n + ' 0 obj\n'); body.forEach(put); put('\nendobj\n'); };
    put('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, '<< /Type /Pages /Count ' + images.length + ' /Kids [' + images.map((_, i) => (3 + i * 3) + ' 0 R').join(' ') + '] >>');
    images.forEach((im, i) => {
      const n = 3 + i * 3, k = Math.min((PAGE.w - 2 * PAGE.margin) / im.w, (PAGE.h - 2 * PAGE.margin) / im.h), w = im.w * k, h = im.h * k;
      const draw = 'q ' + w.toFixed(2) + ' 0 0 ' + h.toFixed(2) + ' ' + ((PAGE.w - w) / 2).toFixed(2) + ' ' + (PAGE.h - PAGE.margin - h).toFixed(2) + ' cm /P Do Q';
      obj(n, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + PAGE.w + ' ' + PAGE.h + '] /Resources << /XObject << /P ' + (n + 2) + ' 0 R >> >> /Contents ' + (n + 1) + ' 0 R >>');
      obj(n + 1, '<< /Length ' + draw.length + ' >>\nstream\n' + draw + '\nendstream');
      obj(n + 2, '<< /Type /XObject /Subtype /Image /Width ' + im.w + ' /Height ' + im.h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + im.data.length + ' >>\nstream\n', im.data, '\nendstream');
    });
    const start = size, count = 3 + images.length * 3;
    put('xref\n0 ' + count + '\n0000000000 65535 f \n');
    for (let n = 1; n < count; n++) put(String(at[n]).padStart(10, '0') + ' 00000 n \n');
    put('trailer\n<< /Size ' + count + ' /Root 1 0 R >>\nstartxref\n' + start + '\n%%EOF');
    return new Blob(parts, { type: 'application/pdf' });
  }

  window.ttBillPdf = async function (look, name, path) {   // path: another bill than the one on the screen
    return new File([pdf(await pictures(look, path))], name + '.pdf', { type: 'application/pdf' });
  };
})();
