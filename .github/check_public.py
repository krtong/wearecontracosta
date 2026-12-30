"""Stops anything from the development folder (3D models, terrain and simulation data, archives, very large files) from being
published with the public site. Runs on every pull request and before every publish. The list of kinds is .gitignore."""
import os
import subprocess
import sys

MAX_MB = 25
ls = lambda *a: [p for p in subprocess.run(['git', 'ls-files', '-z', *a], capture_output=True, text=True, check=True).stdout.split('\0') if p]
files = ls()
bad = ['%s: a kind of file that belongs in the development folder' % p for p in ls('-ci', '--exclude-standard')]
bad += ['%s: a link' % p for p in files if os.path.islink(p)]
bad += ['%s: over %d MB' % (p, MAX_MB) for p in files if os.path.isfile(p) and not os.path.islink(p) and os.path.getsize(p) > MAX_MB * 1e6]
if bad:
    print('These files must not be in the public site repo:')
    print('\n'.join(bad))
    sys.exit(1)
print(len(files), 'files checked, all fine for the public site')
