// 横向选项行：< > 翻页箭头 + 滚轮 + 按住拖拽 + 可拖动的细滚动条(触屏另有原生滑动)
const el = (tag, className, parent) => {
  const node = document.createElement(tag);
  node.className = className;
  if (tag === 'button') node.type = 'button';
  parent?.appendChild(node);
  return node;
};

export class Scroller {
  constructor(host) {
    host.className = 'scroller';
    this.prev = el('button', 'arrow', host);
    this.list = el('div', 'chips', host);
    this.next = el('button', 'arrow', host);
    this.bar = el('div', 'bar', host);
    this.thumb = el('div', 'thumb', this.bar);
    this.prev.textContent = '<';
    this.next.textContent = '>';
    this.prev.setAttribute('aria-label', '向左翻');
    this.next.setAttribute('aria-label', '向右翻');

    const page = (dir) => this.list.scrollBy({ left: dir * this.list.clientWidth * 0.8, behavior: 'smooth' });
    this.prev.addEventListener('click', () => page(-1));
    this.next.addEventListener('click', () => page(1));
    this.list.addEventListener('scroll', () => this.sync(), { passive: true });
    new ResizeObserver(() => this.sync()).observe(this.list);

    host.addEventListener('wheel', (e) => {
      const delta = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      this.list.scrollLeft += delta;
      e.preventDefault();
    }, { passive: false });

    this.#dragList();
    this.#dragThumb();
  }

  // 鼠标按住选项左右拖；拖动过就不触发点选
  #dragList() {
    const { list } = this;
    let from = null;
    let moved = false;
    list.addEventListener('pointerdown', (e) => {
      moved = false;
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      from = { x: e.clientX, scroll: list.scrollLeft, id: e.pointerId };
    });
    list.addEventListener('pointermove', (e) => {
      if (!from || e.pointerId !== from.id) return;
      const dx = e.clientX - from.x;
      if (!moved && Math.abs(dx) < 5) return;
      if (!moved) {
        moved = true;
        list.setPointerCapture(e.pointerId);
        list.classList.add('dragging');
      }
      list.scrollLeft = from.scroll - dx;
    });
    const end = () => {
      from = null;
      list.classList.remove('dragging');
    };
    list.addEventListener('pointerup', end);
    list.addEventListener('pointercancel', end);
    list.addEventListener('pointerleave', () => !moved && end());
    list.addEventListener('click', (e) => {
      if (moved) e.stopPropagation();
      moved = false;
    }, true);
  }

  #dragThumb() {
    const { bar, thumb, list } = this;
    let grab = null; // 指针相对滑块左缘的偏移
    const moveTo = (clientX) => {
      const track = bar.clientWidth - thumb.offsetWidth;
      if (track <= 0) return;
      const x = clientX - bar.getBoundingClientRect().left - grab;
      list.scrollLeft = (x / track) * (list.scrollWidth - list.clientWidth);
    };
    bar.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const rect = thumb.getBoundingClientRect();
      grab = e.clientX >= rect.left && e.clientX <= rect.right ? e.clientX - rect.left : rect.width / 2;
      bar.setPointerCapture(e.pointerId);
      bar.classList.add('dragging');
      moveTo(e.clientX);
    });
    bar.addEventListener('pointermove', (e) => grab !== null && moveTo(e.clientX));
    const end = () => {
      grab = null;
      bar.classList.remove('dragging');
    };
    bar.addEventListener('pointerup', end);
    bar.addEventListener('pointercancel', end);
  }

  reveal(item) {
    this.list.scrollLeft = item.offsetLeft - (this.list.clientWidth - item.offsetWidth) / 2;
  }

  sync() {
    const { list, thumb, bar } = this;
    const { scrollWidth, clientWidth, scrollLeft } = list;
    if (!clientWidth) return;
    const max = scrollWidth - clientWidth;
    const scrollable = max > 1;
    bar.classList.toggle('idle', !scrollable);
    this.prev.disabled = !scrollable || scrollLeft <= 1;
    this.next.disabled = !scrollable || scrollLeft >= max - 1;
    const width = scrollable ? Math.max(28, (clientWidth / scrollWidth) * bar.clientWidth) : bar.clientWidth;
    thumb.style.width = `${width}px`;
    thumb.style.transform = `translateX(${scrollable ? (scrollLeft / max) * (bar.clientWidth - width) : 0}px)`;
  }
}
