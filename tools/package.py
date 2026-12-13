#!/usr/bin/env python3
"""Reproducible, allowlisted archives. No Git state or user files are enumerated."""
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
import hashlib
from build import ROOT, build

DIST = ROOT / 'dist'
SKILL_FILES = ('SKILL.md', 'agents/openai.yaml', 'scripts/render.py', 'assets/mark.svg')
SRC = [
    '.gitignore', 'README.md',
    'src/index.html', 'src/style.css', 'src/core.js', 'src/media.js',
    'src/encode.js', 'src/album.js', 'src/story.js', 'src/app.js',
    'tools/build.py', 'tools/package.py', 'tools/previews.py', 'tools/scenery.py',
    'docs/打开说明.txt', 'docs/制作手册.md', 'docs/使用指南.md',
    'docs/story.jpg', 'docs/album.jpg', 'docs/editor.jpg', 'docs/story.gif', 'docs/album.gif',
    'tests/album.test.cjs', 'tests/story.test.cjs', 'tests/encode.browser.cjs',
    'tests/encode.failure.cjs', 'tests/test_cli.py', 'tests/test_editor.py',
    'assets/audio/album.mp3', 'assets/audio/story.mp3',
    *(f'assets/demo/{i:02}.webp' for i in range(1, 23)),
    *('skill/framelet/' + path for path in SKILL_FILES)
]


def archive(name, paths):
    target = DIST / name
    with ZipFile(target,'w',compression=ZIP_DEFLATED,compresslevel=9) as z:
        for arc, rel in sorted(paths.items()):
            p = ROOT / rel
            if p.is_symlink() or p.resolve() != p.absolute() or not p.is_file():
                raise ValueError(f'Regular project file expected: {rel}')
            if not p.resolve().is_relative_to(ROOT):
                raise ValueError('Source outside project')
            if '..' in Path(arc).parts or Path(arc).is_absolute() or '\\' in arc:
                raise ValueError('Unsafe archive path')
            if p.suffix.lower() in {'.framelet','.heic','.mp4','.mov','.wav','.env','.key','.pem'}:
                raise ValueError('Unapproved file type')
            info = ZipInfo(arc, date_time=(2026,1,1,0,0,0))
            info.create_system=3
            info.external_attr = (0o100755 if p.suffix == '.py' else 0o100644) << 16
            z.writestr(info, p.read_bytes(), compress_type=ZIP_DEFLATED, compresslevel=9)
    with ZipFile(target) as check:
        assert not check.testzip() and set(check.namelist()) == set(paths)
    print(f'{name}  {target.stat().st_size:,} bytes  {len(paths)} files')
    return target


def main():
    editor = DIST / 'Framelet.html'
    build(editor)
    shared = archive('Framelet-分享包.zip', {
        'Framelet/Framelet.html': 'dist/Framelet.html',
        'Framelet/打开说明.txt': 'docs/打开说明.txt',
        'Framelet/只留一张-分镜.jpg': 'docs/story.jpg',
        'Framelet/我们的2026-分镜.jpg': 'docs/album.jpg',
    })
    skill = archive('framelet-skill.zip', {
        **{'framelet/'+path: 'skill/framelet/'+path for path in SKILL_FILES},
        'framelet/assets/Framelet.html':'dist/Framelet.html',
    })
    source = archive('Framelet-源码.zip', {'Framelet/'+path:path for path in SRC})
    manifest = ''.join(hashlib.sha256(p.read_bytes()).hexdigest() + '  ' + p.name + '\n'
                       for p in (editor, shared, skill, source))
    (DIST/'SHA256SUMS.txt').write_text(manifest,encoding='utf8')


if __name__ == '__main__':
    main()
