"""Run the prototype's browser checks using the project's local Chrome harness."""
from pathlib import Path
import argparse
import json
import subprocess

parser = argparse.ArgumentParser()
parser.add_argument('task', choices=['check', 'matrix', 'tour'], default='check', nargs='?')
task = parser.parse_args().task
root = Path(__file__).resolve().parent.parent
output = root / 'qa-output'
output.mkdir(exist_ok=True)
plan = output / 'run.json'
plan.write_text(json.dumps({'url': (root / 'index.html').as_uri(), 'outDir': str(output)}))

harness = (root.parents[1] / 'web/scripts/qa/shoot.mjs').read_text()
hook = 'await takeShots(plan, send, evaluate, errors)'
if harness.count(hook) != 1:
    raise RuntimeError('请核对 web/scripts/qa/shoot.mjs 的截图入口')
helpers = """
const root = process.cwd()
const go = async () => {
  await emulate({w:1440,h:900}, send)
  await navigate(plan.url, send, evaluate)
  await settle(evaluate)
}
const screenshot = async name => {
  await settle(evaluate)
  await sleep(110)
  const {data} = await send('Page.captureScreenshot', {format:'png'})
  writeFileSync(join(plan.outDir, name+'.png'), Buffer.from(data, 'base64'))
}
"""
script = output / 'run.mjs'
script.write_text(harness.replace(hook, helpers + (root / 'src' / (task + '.js')).read_text()))
subprocess.run(['node', script, plan], cwd=root, check=True)
