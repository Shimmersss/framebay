export function browsePack({dialog, api, receive, cue, mode}) {
  const $ = id=>document.getElementById(id)
  dialog('创作素材库', `
    <div id="pack">
      <div id="packGroups"></div>
      <div class="packFilters">
        <input type="search" id="packQuery" placeholder="搜索角色、文件名或用途" aria-label="搜索素材">
        <select id="packSub" aria-label="子分类"><option value="">全部子类</option></select>
        <select id="packKind" aria-label="类型"><option value="">全部类型</option><option>动图</option><option>静图</option><option>视频</option></select>
      </div>
      <div class="packNav"><span id="packInfo" role="status">读取中…</span><button id="packPrev">上一页</button><span id="packPage"></span><button id="packNext">下一页</button></div>
      <div id="packItems"></div>
      <div class="packFooter">
        <div id="packDetail">点选素材查看来源和许可，双击预览大图。</div>
        <button class="soft" id="packAdd" disabled>仅导入</button>
        <button class="primary" id="packUse" disabled>应用到镜头</button>
      </div>
    </div>`)
  const root=$('pack'), modal=root.closest('dialog')
  let group='', page=1, request=0, selected, busy=false, timer
  function controls() {
    const blocked=selected?.kind==='视频' && (mode==='teach'||mode==='chat')
    $('packAdd').disabled=busy||!selected
    $('packUse').disabled=busy||!selected||blocked
    $('packUse').textContent=blocked?'此镜头仅支持图片':mode==='teach'?'用于第 '+(cue+1)+' 句':mode==='chat'?'替换角色贴图':'应用到镜头'
  }
  function select(x,b) {
    selected=x
    root.querySelector('.packCard.active')?.classList.remove('active')
    b.classList.add('active')
    const detail=$('packDetail')
    detail.textContent=x.name+' · '+x.license+' '
    if (x.source) {
      const a=document.createElement('a')
      a.href=x.source;a.rel='noopener noreferrer';a.target='_blank';a.textContent='来源 ↗'
      detail.append(a)
    }
    controls()
  }
  async function load() {
    const epoch=++request
    const sub=$('packSub').value
    const params=new URLSearchParams({group,sub,kind:$('packKind').value,q:$('packQuery').value,page})
    $('packInfo').textContent='读取中…'
    selected=null;controls()
    $('packDetail').textContent='点选素材查看许可，双击预览大图。'
    $('packItems').replaceChildren()
    try {
      const data=await api('library?'+params)
      if (!root.isConnected||epoch!==request) return
      $('packGroups').replaceChildren()
      for (const [key,count] of [['',data.total],...Object.entries(data.groups)]) {
        const b=document.createElement('button')
        b.textContent=(key||'全部')+' '+count
        b.classList.toggle('active',group===key)
        b.onclick=()=>{group=key;$('packSub').value='';page=1;load()}
        $('packGroups').append(b)
      }
      $('packSub').replaceChildren(new Option('全部子类',''),...data.sections.map(s=>new Option(s,s)))
      $('packSub').value=sub
      page=data.page
      $('packPage').textContent=page+' / '+data.pages
      $('packPrev').disabled=page<=1
      $('packNext').disabled=page>=data.pages
      $('packInfo').textContent=!data.total?'未配置素材包，请先建立本地索引':!data.online?'素材盘未连接':data.count+' 项匹配'
      if (!data.online) return
      for (const x of data.items) {
        const b=document.createElement('button'), video=x.kind==='视频'
        b.className='packCard';b.title=x.name+' · '+x.license
        const preview=document.createElement(video?'video':'img')
        if (video) {
          preview.muted=true;preview.loop=true;preview.playsInline=true
          b.onmouseenter=()=>preview.play().catch(()=>{})
          b.onmouseleave=()=>preview.pause()
        } else {preview.loading='lazy'; preview.alt=x.name}
        preview.src=x.url
        const label=document.createElement('span')
        label.textContent=x.name
        const kind=document.createElement('small')
        kind.textContent=x.sub+' · '+x.kind
        b.append(preview,label,kind)
        b.onclick=()=>select(x,b)
        b.ondblclick=()=>window.open(x.url,'_blank','noopener,noreferrer')
        $('packItems').append(b)
      }
    } catch(e) {
      if (root.isConnected && epoch===request)
        $('packInfo').textContent=e.message==='地址不存在'?'当前服务尚未加载素材库，请在正常会话重启工作站':e.message
    }
  }
  async function choose(use) {
    if (busy||!selected) return
    const pick=selected
    busy=true;controls()
    try {
      const a=await api('library/import',{id:pick.id})
      const stillHere=root.isConnected&&modal.open
      if (stillHere&&use) modal.close()
      receive(a,stillHere&&use,cue)
      if (stillHere&&!use) $('packDetail').textContent='已加入我的素材 · '+a.name
    } catch(e) {if(root.isConnected)$('packDetail').textContent=e.message}
    finally {busy=false;if(root.isConnected) controls()}
  }
  $('packQuery').oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>{page=1;load()},200)}
  $('packSub').onchange=$('packKind').onchange=()=>{page=1;load()}
  $('packPrev').onclick=()=>{page--;load()}
  $('packNext').onclick=()=>{page++;load()}
  $('packAdd').onclick=()=>choose(false)
  $('packUse').onclick=()=>choose(true)
  modal.addEventListener('close',()=>{clearTimeout(timer);request++;root.replaceChildren()}, {once:true})
  load()
}
