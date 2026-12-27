import {useEffect,useState} from 'react'

// Only view preferences belong here. Measurements stay in the existing private store.
export function useChoice(key:string,initial:number,allowed?:readonly number[]):readonly [number,React.Dispatch<React.SetStateAction<number>>]
export function useChoice(key:string,initial:string,allowed?:readonly string[]):readonly [string,React.Dispatch<React.SetStateAction<string>>]
export function useChoice(key:string,initial:boolean):readonly [boolean,React.Dispatch<React.SetStateAction<boolean>>]
export function useChoice<T extends string|number|boolean>(key:string,initial:T,allowed?:readonly T[]):readonly [T,React.Dispatch<React.SetStateAction<T>>]
export function useChoice<T extends string|number|boolean>(key:string,initial:T,allowed?:readonly T[]){
  const name='puls.view.'+key
  const [v,set]=useState<T>(()=>{
    try {
      const value=JSON.parse(localStorage.getItem(name)??'null')
      if(typeof value===typeof initial && (!allowed||allowed.includes(value)))return value
    }catch{}
    return initial
  })
  useEffect(()=>{try{localStorage.setItem(name,JSON.stringify(v))}catch{}},[name,v])
  return [v,set] as const
}
