    // --- LIGHTWEIGHT PHOTO MARKUP (Red #c94a4a, Blue #3b6fb6, Yellow Highlighter, Eraser, Crop) ---
    function setMarkupTool(tool) {
      state.markup.tool = tool;
      state.markup.cropRect = null;
      const rectEl = document.getElementById('markup-crop-rect');
      const applyBtn = document.getElementById('markup-apply-crop-btn');
      if (rectEl) rectEl.classList.add('hidden');
      if (applyBtn) applyBtn.classList.add('hidden');
      document.querySelectorAll('.markup-tool-btn').forEach(btn => {
        btn.classList.toggle('is-active', btn.dataset.mtool === tool);
      });
      triggerHaptic('light');
    }

    function openPhotoMarkup(mode, target) {
      let src = null;
      if (mode === 'entry') {
        const item = db.entries.find(e => e.id === target);
        if (item) src = getEntryPhotoSrc(item);
      } else if (target === 'notesfs') {
        src = state.notesFsPhoto;
      } else if (state.composers[target]) {
        src = state.composers[target].photo;
      }
      if (!src) { showToast('No photo to mark up'); return; }
      closePhotoLightbox();
      state.markup.mode = mode;
      state.markup.target = target;
      state.markup.origSrc = src;
      state.markup.strokes = [];
      state.markup.cropRect = null;
      setMarkupTool('red');

      const modal = document.getElementById('photo-markup-modal');
      if (modal) modal.classList.add('is-open');

      const img = new Image();
      img.onload = () => {
        state.markup.imgObj = img;
        const maxDim = 960;
        const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 640, img.naturalHeight || 480));
        const w = Math.max(120, Math.round((img.naturalWidth || 640) * scale));
        const h = Math.max(90, Math.round((img.naturalHeight || 480) * scale));
        const base = document.getElementById('markup-base-canvas');
        const draw = document.getElementById('markup-draw-canvas');
        if (base && draw) {
          base.width = w; base.height = h;
          draw.width = w; draw.height = h;
          base.getContext('2d').drawImage(img, 0, 0, w, h);
          draw.getContext('2d').clearRect(0, 0, w, h);
        }
      };
      img.src = src;
    }

    function closePhotoMarkup() {
      const modal = document.getElementById('photo-markup-modal');
      if (modal) modal.classList.remove('is-open');
      state.markup.drawing = false;
      state.markup.cropStart = null;
      state.markup.cropRect = null;
    }

    function redrawMarkupStrokes() {
      const draw = document.getElementById('markup-draw-canvas');
      if (!draw) return;
      const ctx = draw.getContext('2d');
      ctx.clearRect(0, 0, draw.width, draw.height);
      for (const st of state.markup.strokes) {
        if (!st.pts || st.pts.length < 2) continue;
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (st.tool === 'eraser') {
          ctx.globalCompositeOperation = 'destination-out';
          ctx.strokeStyle = 'rgba(0,0,0,1)';
          ctx.lineWidth = Math.max(18, draw.width * 0.04);
        } else if (st.tool === 'highlight') {
          ctx.globalCompositeOperation = 'source-over';
          ctx.strokeStyle = 'rgba(244, 208, 63, 0.45)';
          ctx.lineWidth = Math.max(18, draw.width * 0.036);
        } else if (st.tool === 'blue') {
          ctx.globalCompositeOperation = 'source-over';
          ctx.strokeStyle = '#3b6fb6';
          ctx.lineWidth = Math.max(4, draw.width * 0.008);
        } else {
          ctx.globalCompositeOperation = 'source-over';
          ctx.strokeStyle = '#c94a4a';
          ctx.lineWidth = Math.max(4, draw.width * 0.008);
        }
        ctx.beginPath();
        ctx.moveTo(st.pts[0].x, st.pts[0].y);
        for (let i = 1; i < st.pts.length; i++) ctx.lineTo(st.pts[i].x, st.pts[i].y);
        ctx.stroke();
        ctx.restore();
      }
    }

    function getMarkupCanvasPos(e, canvas) {
      const r = canvas.getBoundingClientRect();
      return {
        x: Math.max(0, Math.min(canvas.width, (e.clientX - r.left) * (canvas.width / r.width))),
        y: Math.max(0, Math.min(canvas.height, (e.clientY - r.top) * (canvas.height / r.height))),
        dx: Math.max(0, Math.min(r.width, e.clientX - r.left)),
        dy: Math.max(0, Math.min(r.height, e.clientY - r.top))
      };
    }

    function onMarkupPointerDown(e) {
      const draw = document.getElementById('markup-draw-canvas');
      if (!draw) return;
      e.preventDefault();
      e.stopPropagation();
      const pt = getMarkupCanvasPos(e, draw);

      if (state.markup.tool === 'crop') {
        state.markup.cropStart = pt;
        const rectEl = document.getElementById('markup-crop-rect');
        const applyBtn = document.getElementById('markup-apply-crop-btn');
        const onMove = (ev) => {
          const p = getMarkupCanvasPos(ev, draw);
          const x = Math.min(pt.x, p.x), y = Math.min(pt.y, p.y);
          const w = Math.abs(p.x - pt.x), h = Math.abs(p.y - pt.y);
          state.markup.cropRect = { x, y, w, h };
          if (rectEl) {
            rectEl.style.left = Math.min(pt.dx, p.dx) + 'px';
            rectEl.style.top = Math.min(pt.dy, p.dy) + 'px';
            rectEl.style.width = Math.abs(p.dx - pt.dx) + 'px';
            rectEl.style.height = Math.abs(p.dy - pt.dy) + 'px';
            rectEl.classList.remove('hidden');
          }
          if (applyBtn) applyBtn.classList.toggle('hidden', w < 16 || h < 16);
        };
        const onUp = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        return;
      }

      const stroke = { tool: state.markup.tool, pts: [{ x: pt.x, y: pt.y }, { x: pt.x + 0.1, y: pt.y + 0.1 }] };
      state.markup.strokes.push(stroke);
      state.markup.drawing = true;
      redrawMarkupStrokes();

      const onMove = (ev) => {
        if (!state.markup.drawing) return;
        const p = getMarkupCanvasPos(ev, draw);
        stroke.pts.push({ x: p.x, y: p.y });
        redrawMarkupStrokes();
      };
      const onUp = () => {
        state.markup.drawing = false;
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    }

    function undoMarkupStroke() {
      if (state.markup.strokes.length) {
        state.markup.strokes.pop();
        redrawMarkupStrokes();
        triggerHaptic('light');
      }
    }

    function resetMarkup() {
      state.markup.strokes = [];
      state.markup.cropRect = null;
      const rectEl = document.getElementById('markup-crop-rect');
      const applyBtn = document.getElementById('markup-apply-crop-btn');
      if (rectEl) rectEl.classList.add('hidden');
      if (applyBtn) applyBtn.classList.add('hidden');
      if (state.markup.origSrc) {
        const img = new Image();
        img.onload = () => {
          const base = document.getElementById('markup-base-canvas');
          const draw = document.getElementById('markup-draw-canvas');
          const maxDim = 960;
          const sc = Math.min(1, maxDim / Math.max(img.naturalWidth || 640, img.naturalHeight || 480));
          const w = Math.max(120, Math.round((img.naturalWidth || 640) * sc));
          const h = Math.max(90, Math.round((img.naturalHeight || 480) * sc));
          if (base && draw) {
            base.width = w; base.height = h;
            draw.width = w; draw.height = h;
            base.getContext('2d').drawImage(img, 0, 0, w, h);
            draw.getContext('2d').clearRect(0, 0, w, h);
          }
        };
        img.src = state.markup.origSrc;
      }
    }

    function applyMarkupCrop() {
      const cr = state.markup.cropRect;
      const base = document.getElementById('markup-base-canvas');
      const draw = document.getElementById('markup-draw-canvas');
      if (!cr || cr.w < 16 || cr.h < 16 || !base || !draw) return;
      const comp = document.createElement('canvas');
      comp.width = Math.round(cr.w);
      comp.height = Math.round(cr.h);
      const cc = comp.getContext('2d');
      cc.drawImage(base, cr.x, cr.y, cr.w, cr.h, 0, 0, comp.width, comp.height);
      cc.drawImage(draw, cr.x, cr.y, cr.w, cr.h, 0, 0, comp.width, comp.height);
      base.width = comp.width; base.height = comp.height;
      draw.width = comp.width; draw.height = comp.height;
      base.getContext('2d').drawImage(comp, 0, 0);
      draw.getContext('2d').clearRect(0, 0, draw.width, draw.height);
      state.markup.strokes = [];
      state.markup.cropRect = null;
      const rectEl = document.getElementById('markup-crop-rect');
      const applyBtn = document.getElementById('markup-apply-crop-btn');
      if (rectEl) rectEl.classList.add('hidden');
      if (applyBtn) applyBtn.classList.add('hidden');
      triggerHaptic('medium');
      showToast('Cropped');
    }

    function savePhotoMarkup() {
      const base = document.getElementById('markup-base-canvas');
      const draw = document.getElementById('markup-draw-canvas');
      if (!base || !draw) return;
      const comp = document.createElement('canvas');
      comp.width = base.width;
      comp.height = base.height;
      const cc = comp.getContext('2d');
      cc.drawImage(base, 0, 0);
      cc.drawImage(draw, 0, 0);
      const dataUrl = comp.toDataURL('image/png');

      if (state.markup.mode === 'entry') {
        const item = db.entries.find(e => e.id === state.markup.target);
        if (item) item.photo = dataUrl;
        saveDB();
        renderAll();
      } else if (state.markup.target === 'notesfs') {
        state.notesFsPhoto = dataUrl;
        const imgEl = document.getElementById('notes-fs-photo-img');
        if (imgEl) imgEl.src = dataUrl;
      } else if (state.composers[state.markup.target]) {
        state.composers[state.markup.target].photo = dataUrl;
        const imgEl = document.getElementById(`${state.markup.target}-photo-img`);
        if (imgEl) imgEl.src = dataUrl;
      }
      closePhotoMarkup();
      triggerHaptic('medium');
      showToast('Photo saved');
    }

