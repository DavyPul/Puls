import {useEffect,useState} from 'react'
import {lang,type Language} from '../locale'

// Native on-device translation is reserved for free-form explanations absent from the bundled catalog.
// No external text service, storage of messages, or transmission of health data.
type LocalEngine={translate:(s:string)=>Promise<string>;destroy:()=>void}
type Options={sourceLanguage:string;targetLanguage:string}
type BrowserTranslator={availability:(o:Options)=>Promise<string>;create:(o:Options)=>Promise<LocalEngine>}
const engine=()=>typeof window==='undefined'?undefined:(window as Window&{Translator?:BrowserTranslator}).Translator
export const supported=()=>!!engine()
const options=(target:Language)=>({sourceLanguage:'nl',targetLanguage:target})
export async function prepare(target:Language){
  const api=engine()
  if(!api||target==='nl')return
  const opts=options(target)
  try {
    if(await api.availability(opts)==='downloadable'){
      const model=await api.create(opts)
      model.destroy()
    }
  }catch{ /* The local catalog is available on every device. */ }
}
let local:Promise<LocalEngine|undefined>|undefined
async function ready(){
  const api=engine(),opts=options(lang)
  try{
    if(api&&lang!=='nl'&&await api.availability(opts)==='available')return await api.create(opts)
  }catch{}
}
const memory=new Map<string,Promise<string>>()
function lookup(input:string){
  const old=memory.get(input)
  if(old)return old
  if(memory.size>=300)memory.delete(memory.keys().next().value!)
  const result=(local??=ready()).then(async model=>{
    if(!model)return input
    const text=await model.translate(input.trim())
    return text?input.replace(input.trim(),()=>text):input
  }).catch(()=>input)
  memory.set(input,result)
  return result
}
export function Explanation({source}:{source:string}){
  const [value,set]=useState<{source:string;text:string}>()
  useEffect(()=>{
    let active=true
    void lookup(source).then(text=>{if(active)set({source,text})})
    return ()=>{active=false}
  },[source])
  return value?.source===source?value.text:source
}
