import test from 'node:test'
import assert from 'node:assert/strict'
import { collection, locate } from '../library.mjs'
import { chatFrame, chatImageIds, demo, scene, validate } from '../web/project.js'
import { gifIndex, reactionAt } from '../web/reactions.js'
import { stickerClock } from '../web/gifs.js'

const assets = new Map([['a',{kind:'image'}],['b',{kind:'image'}],['v',{kind:'video'}]])
const teach = {kind:'blackboard',visual:'steps',notes:'例子',cuts:[.8,1.75],reactions:['a','','b']}
const subject = scene({teach, caption:'猜一猜\n试一试\n看结果'})
const p = {...demo,ratio:'9:16',scenes:[subject]}

test('reaction slots survive validation, follow cue boundaries and keep an empty slot playing',()=>{
  const checked=validate(p,assets)
  const s=checked.scenes[0], context=chatFrame(checked,0,assets)
  assert.deepEqual(chatImageIds(s,context),['a','','b'])
  assert.equal(stickerClock(s,context,1,0),1)
  assert.equal(stickerClock(s,context,1,2),null)
  assert.equal(stickerClock(s,context,1.75,2),0)
  assert.equal(stickerClock(s,context,1.75,0),null)
  assert.equal(reactionAt(s,4,.8).line.text,'试一试')
  assert.equal(reactionAt(s,4,1.749).slot,0)
  assert.equal(reactionAt(s,4,0).slot,0)
})
test('rejects paths, non-images and oversized lists',()=>{
  for(const reactions of [['v'],['../file'],[null],Array(32).fill('a'),{}])
    assert.throws(()=>validate({...p,scenes:[{...subject,teach:{...teach,reactions}}]},assets),/表情/)
  assert.throws(()=>locate('../'),/未登记/)
})
test('GIF clock respects variable delays, loop wrap and backward seeks',()=>{
  const delays=[40,120,80]
  assert.deepEqual([0,.04,.12,.159,.16,.239,.24,.28,.041,0].map(t=>gifIndex(delays,t)),[0,1,1,1,2,2,0,1,1,0])
})
test('catalog returns bounded public metadata without local paths',()=>{
  const data=collection(new URLSearchParams('page=0'))
  assert.equal(data.page,1)
  assert.ok(data.items.length<=20)
  for(const item of data.items){
    assert.equal(item.file,undefined)
    assert.equal(item.url,'/library/'+item.id)
    assert.match(item.id,/^[a-f0-9]{64}$/)
  }
  assert.equal(data.root,undefined)
})
test('the silent board is separate from reactions and arbitrary video is rejected',()=>{
  const clip={...subject, asset:'board',volume:0}
  const attached={...p,scenes:[clip]}
  const tracks=new Map(assets)
  tracks.set('board',{kind:'video',sound:false,duration:5})
  assert.throws(()=>validate(attached,tracks),/聚焦/)
  tracks.get('board').boardPlate=true
  assert.equal(chatFrame(validate(attached,tracks),0,tracks).boardPlate,true)
  tracks.get('board').sound=true
  assert.throws(()=>validate(attached,tracks),/聚焦/)
})
