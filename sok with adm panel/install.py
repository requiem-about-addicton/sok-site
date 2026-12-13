#!/usr/bin/env python3
"""Install the gallery update into an existing sok-site checkout."""
import argparse
import json
from pathlib import Path
import shutil

IDS = {
    'Свадебная фотография': 'wedding',
    'Концертная съёмка': 'concert',
    'Студийный портрет': 'studio',
    'Городская фотография': 'city',
    'Детская фотосессия': 'kids',
    'Мероприятия и праздники': 'events',
    'Семейная съёмка и крещение': 'family',
    'Личные портреты': 'portraits',
}
FIELDS = '''               - { label: "ID галереи (латиница, уникальный)", name: "gallery_id", widget: "string", required: false, hint: "Не меняйте ID существующей галереи, чтобы её ссылка не сломалась." }
               - { label: "Описание галереи", name: "gallery_description", widget: "text", required: false }
               - label: "Фотографии галереи"
                 name: "gallery_photos"
                 widget: "list"
                 required: false
                 collapsed: true
                 fields:
                   - { label: "Фотография", name: "image", widget: "image" }
                   - { label: "Подпись / alt", name: "alt", widget: "string", required: false }
               - label: "Видео галереи"
                 name: "gallery_videos"
                 widget: "list"
                 required: false
                 collapsed: true
                 fields:
                   - { label: "Название", name: "title", widget: "string", required: false }
                   - { label: "Ссылка на видео", name: "url", widget: "string", hint: "MP4, WebM, YouTube или ссылка на видео на другой платформе." }
                   - { label: "Обложка MP4 / WebM", name: "poster", widget: "image", required: false }
'''

def replace_once(text, old, new):
    if text.count(old) != 1:
        raise ValueError(f'Ожидался один фрагмент кода: {old[:120]}')
    return text.replace(old, new, 1)

def patch_app(text):
    if 'data-gallery-link' in text:
        return text
    start = text.index('  function buildPortfolio(')
    end = text.index('  function buildServices(', start)
    body = text[start:end]
    body = replace_once(body, '''      return `<article''', '''      const galleryHref = item.gallery_id ? `gallery.html?album=${encodeURIComponent(item.gallery_id)}` : '';
      const openTag = galleryHref ? `<a class="project-open" data-gallery-link href="${esc(galleryHref)}" aria-label="Открыть галерею ${esc(item.title)}">` : `<button class="project-open" type="button" aria-label="Открыть работу ${esc(item.title)}">`;
      const closeTag = galleryHref ? '</a>' : '</button>';
      return `<article''')
    body = replace_once(body, '        <button class="project-open" type="button" aria-label="Открыть работу ${esc(item.title)}">', '        ${openTag}')
    body = replace_once(body, '          <span class="project-arrow">↗︎</span>', '          <span class="project-arrow">${item.category === \'video\' ? \'▶\' : \'↗︎\'}</span>')
    body = replace_once(body, '        </button>', '        ${closeTag}')
    text = text[:start] + body + text[end:]
    return replace_once(text, "projects.forEach(p => $('.project-open', p)?.addEventListener('click', () => showProject(p)));", "projects.forEach(p => $('button.project-open', p)?.addEventListener('click', () => showProject(p)));")

def patch_config(text):
    if 'name: "gallery_id"' in text:
        return text
    anchor = '           - label: "10 · Заголовок команды"'
    # Align indentation to the actual section, not GitHub rendering.
    lines = text.splitlines(keepends=True)
    pos = next(i for i, line in enumerate(lines) if line.strip() == anchor.strip())
    field_line = next(line for line in lines if line.strip().startswith('- { label: "Позиция фото", name: "object_position"'))
    indent = len(field_line) - len(field_line.lstrip())
    fields = '\n'.join(' ' * (indent - 15) + line if indent >= 15 else line[15-indent:] for line in FIELDS.splitlines()) + '\n'
    lines.insert(pos, fields)
    label_pos = next(i for i,line in enumerate(lines) if line.strip().startswith('- { label: "Портреты", name: "portrait"'))
    pad = lines[label_pos][:len(lines[label_pos])-len(lines[label_pos].lstrip())]
    lines.insert(label_pos+1, pad + '- { label: "Видео", name: "video", widget: "string", required: false }\n')
    return ''.join(lines)

def patch_data(data):
    portfolio = data['portfolio']
    used = {p['gallery_id'] for p in portfolio if p.get('gallery_id')}
    for p in portfolio:
        if p.get('gallery_id'):
            continue
        gid = IDS.get(p.get('title'))
        if not gid:
            continue
        if gid in used:
            raise ValueError(f'Дублирующийся ID: {gid}')
        p['gallery_id'] = gid
        p.setdefault('gallery_photos', [])
        used.add(gid)
    missing = set(IDS.values()) - used
    if missing:
        raise ValueError('Не найдены карточки для ID: ' + ', '.join(sorted(missing)) + '. Проверьте названия карточек.')
    if 'video' not in used:
        portfolio.append({'title':'Видеосъёмка','category':'video','image':'assets/gallery-video-cover.svg','alt':'Видеоработы СОК Медиа','size':'normal','enabled':True,'object_position':'center center','gallery_id':'video','gallery_videos':[]})
    data.setdefault('category_labels', {}).setdefault('video','Видео')
    return data

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('repository', type=Path, help='Путь к папке sok-site или sok with adm panel')
    parser.add_argument('--check', action='store_true', help='Проверить совместимость без записи')
    args = parser.parse_args()
    root = args.repository.resolve()
    if (root / 'sok with adm panel').is_dir():
        root = root / 'sok with adm panel'
    app, config, data = (root / p for p in ('app.js','admin/config.yml','content/site.json'))
    # Compute everything first. If the code differs, no files will be overwritten.
    changes = {app: patch_app(app.read_text(encoding='utf-8')), config:patch_config(config.read_text(encoding='utf-8')), data:json.dumps(patch_data(json.loads(data.read_text(encoding='utf-8'))),ensure_ascii=False,indent=2)+'\n'}
    source = Path(__file__).resolve().parent / 'site-files'
    for f in source.rglob('*'):
        if f.is_file():
            target = root / f.relative_to(source)
            if target.exists() and target.read_bytes() != f.read_bytes():
                raise ValueError(f'Файл уже существует и отличается: {target}. Сохраните его отдельно.')
    print('Проверено:', root)
    if args.check:
        print('Совместимость по фрагментам кода подтверждена; файлы не изменены.')
        return
    for path, content in changes.items():
        backup = path.with_suffix(path.suffix + '.before-gallery.bak')
        if not backup.exists():
            shutil.copy2(path,backup)
        path.write_text(content,encoding='utf-8')
    for f in source.rglob('*'):
        if f.is_file():
            target = root / f.relative_to(source); target.parent.mkdir(parents=True,exist_ok=True); shutil.copy2(f,target)
    print('Готово. Изменены app.js, admin/config.yml, content/site.json; добавлены файлы галереи.')
    print('Резервные копии *.before-gallery.bak не нужно публиковать на GitHub.')

if __name__ == '__main__':
    main()
