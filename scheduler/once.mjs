// For a private system scheduler with secrets injected at runtime.
import {tick} from './tick.mjs'
try{
  await tick(process.env)
}catch{
  console.error('Puls dispatch failed. Check the scheduler and the private app.')
  process.exitCode=1
}
