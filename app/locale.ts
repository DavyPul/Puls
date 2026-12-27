export const languages={nl:'Nederlands',en:'English',de:'Deutsch',fr:'Français'}
export type Language=keyof typeof languages
export function selected():Language{
  try {
    const key=localStorage.getItem('puls.language')
    if(key&&Object.hasOwn(languages,key))return key as Language
  }catch{}
  return 'nl'
}
export const lang=selected()
export const locale={nl:'nl-BE',fr:'fr-BE',en:'en-GB',de:'de-DE'}[lang]
const direct=new Set<string>()
export const alreadyLocalized=(s:string)=>direct.has(s)
export function l(nl:string,en:string,de:string,fr:string){
  const value={nl,en,de,fr}[lang]
  if(lang!=='nl')direct.add(value)
  return value
}
