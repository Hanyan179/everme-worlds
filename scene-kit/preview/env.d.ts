// SPDX-License-Identifier: AGPL-3.0-only
export {};
declare global {
interface ImportMeta{
  glob<T>(pattern:string,options:{eager:true}):Record<string,T>;
}
}
