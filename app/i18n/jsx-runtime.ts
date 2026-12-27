import {jsx as render,jsxs as many} from 'react/jsx-runtime'
import {localProps} from './strings'
export {Fragment,type JSX} from 'react/jsx-runtime'
export const jsx:typeof render=(type,props,key)=>render(type,localProps(type,props),key)
export const jsxs:typeof many=(type,props,key)=>many(type,localProps(type,props),key)
