const find = selector => document.querySelector(selector)
const canvas = find('canvas'), ctx = canvas.getContext('2d')
const map = document.createElement('canvas'), brush = map.getContext('2d')
map.width = 1024; map.height = 640
const names = ['霜湾','琥珀','青岚','赤原','月泽','紫杉']
const colors = ['#99e6ff','#ffd379','#60ffbc','#ff8b77','#f2efa8','#d6abff']
const orders = ['采集','筑防','远征']
const {instance:{exports:core}} = await WebAssembly.instantiate(await (await fetch('core.wasm')).arrayBuffer())
let selected=0, running=true, speed=1, zoom=1, left=0, topEdge=0, epoch=0, states=[], seed=731
const pending=new Set(), revisions=names.map(()=>0)
function fit(){
  canvas.width=innerWidth; canvas.height=innerHeight
  zoom=Math.min(innerWidth/1024,innerHeight/640)
  left=(innerWidth-1024*zoom)/2; topEdge=(innerHeight-640*zoom)/2
}
function start(){
  epoch++; pending.clear(); states=[]; fit()
  const address=core.init(seed), tiles=new Uint8Array(core.memory.buffer,address,1024*640)
  const image=brush.createImageData(1024,640)
  tiles.forEach((height,index)=>{
    const shade=(height-(tiles[index-1025]??height))*1.7+((index*17%31)-15)*0.45
    const color=height<48?[29,69,91]:height<78?[38,100,123]:height<91?[66,145,151]:height<100?[222,202,143]:height<142?[143,164,95]:height<170?[92,135,82]:height<197?[55,99,76]:height<222?[133,132,112]:[218,221,200]
    image.data.set([...color.map(channel=>channel+shade),255],index*4)
  })
  brush.putImageData(image,0,0)
  find('select').value=1; find('#status').textContent=''
}
async function chat(prompt){
  const response=await fetch(find('#endpoint').value,{method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(30000),body:JSON.stringify({model:find('#model').value,messages:[{role:'user',content:prompt+'\n'+JSON.stringify(states)}]})})
  if(!response.ok) throw Error(response.status)
  return (await response.json()).choices[0].message.content.trim()
}
async function delegate(index){
  const version=epoch, revision=revisions[index]
  pending.add(index)
  try{
    const reply=await chat(`你只控制${names[index]}。根据各国状态选择 0采集 1筑防 2远征。仅返回一个数字。`)
    if(!/^[012]$/.test(reply)) throw Error('invalid order')
    if(version===epoch && revision===revisions[index]) core.control(index,2,Number(reply))
  }catch{if(version===epoch) find('#status').textContent=names[index]+'：模型不可用或指令无效，保留原令'}
  finally{if(version===epoch) pending.delete(index)}
}
find('#ask').onclick=async()=>{
  const output=find('#answer'); output.textContent='分析中…'
  try{output.textContent=await chat(find('#question').value||'分析各国风险')}catch{output.textContent='请检查模型地址、模型名称和跨域设置'}
}
const buttons=names.map((name,index)=>{
  const button=document.createElement('button'); find('#list').append(button)
  button.style.color=colors[index]; button.onclick=()=>{selected=index;find('select').value=states[index].mode}
  return button
})
find('select').onchange=event=>{
  revisions[selected]++; const mode=Number(event.target.value)
  core.control(selected,mode,states[selected].action)
  if(mode===2&&!pending.has(selected)) delegate(selected)
}
function draw(steps){
  const pointer=core.step(steps), buffer=core.memory.buffer
  const [tick,count]=new Float32Array(buffer,pointer,2), frame=new Float32Array(buffer,pointer,50+count*4)
  ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,canvas.width,canvas.height)
  ctx.setTransform(zoom,0,0,zoom,left,topEdge);ctx.imageSmoothingEnabled=false;ctx.drawImage(map,0,0)
  const population=names.map(()=>0)
  for(let offset=50;offset<frame.length;offset+=4){
    const nation=frame[offset+2],size=frame[offset+3]?3:2;population[nation]++
    ctx.fillStyle='#19232c';ctx.fillRect(frame[offset],frame[offset+1],size,size+1)
    ctx.fillStyle=colors[nation];ctx.fillRect(frame[offset],frame[offset+1],size,size-1)
  }
  states=names.map((name,index)=>{
    const [x,y,food,wall,mode,action,loss,updates]=frame.subarray(2+index*8,10+index*8)
    ctx.fillStyle='#243033';ctx.fillRect(x-9,y-8,18,17)
    ctx.fillStyle=wall?colors[index]:'#68716b';ctx.fillRect(x-7,y-6,14,12)
    for(const shift of [-10,4])ctx.fillRect(x+shift,y-12,6,9)
    ctx.fillStyle='#192327';ctx.fillRect(x-2,y,4,8);ctx.fillRect(x-21,y-36,42,18)
    ctx.fillStyle=colors[index];ctx.font='bold 12px sans-serif';ctx.fillText(name,x-12,y-23)
    buttons[index].classList.toggle('active',index===selected)
    buttons[index].textContent=`◆ ${name}　${population[index]} 人　${wall?orders[action]:'陷落'}`
    return {name,x,y,food,wall,mode,action,loss,updates,population:population[index]}
  })
  if(steps && tick%300<steps)states.forEach((town,index)=>{if(town.mode===2&&town.wall&&!pending.has(index))delegate(index)})
  const town=states[selected]
  find('article').innerHTML=`${town.name} · 粮 ${town.food.toFixed(0)} / 城防 ${town.wall.toFixed(0)}<br>训练 ${town.updates} 次 · TD² ${town.loss.toFixed(5)}`
  find('#clock').textContent=`种子 ${seed} · ${tick} 刻 · ${count} 人`
}
canvas.onwheel=event=>{
  const next=Math.max(0.25,Math.min(12,zoom*Math.exp(-event.deltaY/700)))
  left=event.clientX-(event.clientX-left)*next/zoom;topEdge=event.clientY-(event.clientY-topEdge)*next/zoom;zoom=next
}
canvas.onpointerdown=event=>canvas.setPointerCapture(event.pointerId)
canvas.onpointermove=event=>{if(event.buttons){left+=event.movementX;topEdge+=event.movementY}}
find('#fit').onclick=fit;window.onresize=fit
find('#panel').onclick=()=>find('aside').toggleAttribute('hidden')
find('#pause').onclick=event=>{running=!running;event.target.textContent=running?'暂停':'继续'}
find('#speed').onclick=event=>{speed=speed===8?1:speed*2;event.target.textContent=speed+'×'}
find('#fullscreen').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()
find('#reset').onclick=()=>{seed++;start()}
start();draw(0);setInterval(()=>draw(running?speed:0),50)
