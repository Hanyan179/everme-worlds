// SPDX-License-Identifier: AGPL-3.0-only
// This page uses the exported catalogue only. No storage, input files or API.
(() => {
  const get = (id) => document.getElementById(id);
  const { scenes, prompts, methods } = JSON.parse(get('data').textContent);
  const make = (tag, label) => {
    const el = document.createElement(tag);
    if (label) el.textContent = label;
    return el;
  };
  let current = 0;
  let method = 1;
  let timeout;
  function announce(text) {
    clearTimeout(timeout);
    get('notice').textContent = text;
    timeout = setTimeout(() => (get('notice').textContent = ''), 2400);
  }
  const dialog = document.querySelector('dialog');
  dialog.querySelector('button').onclick = () => dialog.close();
  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      announce('已复制提示词');
    } catch {
      const field = dialog.querySelector('textarea');
      field.value = text;
      dialog.showModal();
      field.select();
    }
  }
  function options(root, choices, draw, change) {
    const buttons = choices.map((choice, i) => {
      const button = make('button');
      button.type = 'button';
      draw(button, choice);
      button.addEventListener('click', () => select(i));
      button.addEventListener('keydown', (event) => {
        if (!['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const delta = ['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : -1;
        const j =
          event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? choices.length - 1
              : (i + delta + choices.length) % choices.length;
        select(j);
        buttons[j].focus();
      });
      root.append(button);
      return button;
    });
    function select(index) {
      buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
      change(choices[index], index);
    }
    select(0);
  }
  options(
    get('looks'),
    scenes,
    (button, item) => {
      const image = make('img');
      image.src = item.image;
      image.alt = '';
      button.append(image, make('span', item.title));
    },
    (item, i) => {
      current = i;
      get('poster').src = item.image;
      get('order').textContent = [i + 1, scenes.length].map((n) => String(n).padStart(2, '0')).join('  /  ');
      get('scene').textContent = item.title;
      get('play').href = 'scene-kit/preview.html?look=' + encodeURIComponent(item.id) + '&n=3';
      get('topic').textContent = '画面设置';
      get('story').textContent = '每组可见物件 · 横屏 ' + item.wide + ' 件，竖屏 ' + item.portrait + ' 件';
    },
  );
  methods.forEach(({ title, description }, i) => {
    const label = make('label');
    const radio = make('input');
    radio.type = 'radio';
    radio.name = 'selection';
    radio.checked = method === i;
    radio.onchange = () => {
      if (radio.checked) method = i;
    };
    const detail = make('span');
    detail.append(make('strong', title), make('small', description));
    label.append(radio, detail);
    get('methods').append(label);
  });
  options(
    get('choices'),
    prompts,
    (button, prompt) => {
      button.textContent = prompt.title;
    },
    (prompt) => {
      get('name').textContent = prompt.name;
      get('prompt').textContent = prompt.text;
    },
  );
  const template = () => scenes[current].templates[method];
  get('copy').onclick = () => copy(get('prompt').textContent);
  get('brief').onclick = () => {
    const { title } = scenes[current];
    const guide = prompts.find((p) => p.name === 'everme_make_it_mine');
    copy(
      [
        '按我选定的「' + title + '」和以下结构编排自己的私人场景。',
        '编排方式为「' + methods[method].title + '」。沿用我指定的意图和资料范围，缺少时先问我。现在只预演，不保存。',
        guide.text,
        '以下是仅供校验和预演的结构模板。',
        JSON.stringify(template(), null, 2),
      ].join('\n\n'),
    );
  };
  get('download').onclick = () => {
    const file = new Blob([JSON.stringify(template(), null, 2) + '\n'], { type: 'application/json' });
    const url = URL.createObjectURL(file);
    const link = make('a');
    link.href = url;
    link.download = 'everme-' + scenes[current].id.slice(5) + '-' + methods[method].id + '.scene.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    announce('已请求下载场景模板');
  };
})();
