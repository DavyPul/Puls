import {jsxDEV as render} from 'react/jsx-dev-runtime'
import {localProps} from './strings'
export {Fragment,type JSX} from 'react/jsx-dev-runtime'
export const jsxDEV:typeof render=(type,props,...rest)=>render(type,localProps(type,props),...rest)
