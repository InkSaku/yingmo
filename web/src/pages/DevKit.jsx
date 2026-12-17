import { useState } from 'react'
import fountain from '../assets/fountain.jpg'
import { ChoicePicker } from '../ui/Picker.jsx'
import { Capsule, Dialog, Sheet, Tabs, Toast } from '../ui/ExtraControls.jsx'
import { Button, Chip, PhotoFrame, Pill, Row, State, CameraSticker, InkDropSticker, NibSticker, TextField } from '../ui/Primitives.jsx'
import '../styles/kit.css'

const examples = [
  { value: 'all', label: '全部', content: '周末散步，雨后买花，以及回家的那一盏灯。' },
  { value: 'notes', label: '随记', content: '雨停得比我以为的晚。' },
]

export default function DevKit() {
  const [visibility, setVisibility] = useState('public')
  const [tab, setTab] = useState('all')
  const [open, setOpen] = useState('')
  const [toast, setToast] = useState('')
  const close = () => setOpen('')

  return (
    <main id="main" tabIndex={-1} className="wrap kit">
      <header className="kit-heading settle"><h1>组件预览</h1><NibSticker /><CameraSticker /><InkDropSticker /></header>
      <section className="kit-section" aria-labelledby="kit-controls">
        <h2 id="kit-controls">控件</h2>
        <div className="kit-controls">
          <div className="kit-actions">
            <Pill onClick={() => setOpen('dialog')}>打开对话框</Pill>
            <Capsule onClick={() => setOpen('sheet')}>打开底部面板</Capsule>
            <Chip onClick={() => setToast('这是一条操作提示。')}>显示提示</Chip>
            <Button disabled>暂不可用</Button>
          </div>
          <TextField label="标题" placeholder="写下今天的标题" />
          <label>
            <span>可见范围</span>
            <ChoicePicker label="可见范围" value={visibility} onChange={setVisibility}
              options={[['public', '公开'], ['private', '仅自己']]} />
          </label>
          <Tabs items={examples} value={tab} label="内容类型" onChange={setTab} />
        </div>
      </section>
      <section className="kit-section" aria-labelledby="kit-rows">
        <h2 id="kit-rows">目录</h2>
        <ul className="kit-rows">
          <Row title="我们沿着河边绕了很远才找到那家已经打烊的店，回家以后才发现钥匙就放在上衣最里面的口袋里" detail="文章" />
          <Row title="今天的雨停了。" detail="随记" />
        </ul>
      </section>
      <section className="kit-section" aria-labelledby="kit-photos">
        <h2 id="kit-photos">照片</h2>
        <div className="kit-photos">
          <figure><PhotoFrame src={fountain} /><figcaption>横图</figcaption></figure>
          <figure><PhotoFrame src={fountain} ratio="portrait" /><figcaption>竖图</figcaption></figure>
          <figure><PhotoFrame ratio="square" /><figcaption>无图</figcaption></figure>
          <figure>
            <div className="photo-grid">{Array.from({ length: 9 }, (_, index) => <PhotoFrame key={index} src={fountain} ratio="square" />)}</div>
            <figcaption>九张图</figcaption>
          </figure>
        </div>
      </section>
      <section className="kit-section" aria-labelledby="kit-states">
        <h2 id="kit-states">状态</h2>
        <div className="kit-states">
          <State kind="loading">正在读取记录…</State>
          <State>还没有记录。</State>
          <State kind="error">暂时读不到记录。请重试。</State>
        </div>
      </section>
      <Dialog open={open === 'dialog'} onClose={close} title="对话框">
        <Button onClick={close}>完成</Button>
      </Dialog>
      <Sheet open={open === 'sheet'} onClose={close} title="底部面板">
        <Button onClick={close}>完成</Button>
      </Sheet>
      <Toast message={toast} onDismiss={() => setToast('')} />
    </main>
  )
}
