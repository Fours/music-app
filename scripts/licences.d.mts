/** One piece of open-source software the app ships. */
export interface Licence {
  name: string
  /** Missing for code shipped inside other packages (see `within`). */
  version?: string
  /** An SPDX identifier, such as MIT or OFL-1.1. */
  licence: string
  url?: string
  /** A Swift package the iOS app links, rather than an npm package. */
  swift?: true
  /** The packages this code ships inside, when it isn't a package of its own. */
  within?: string[]
  /** The licence's full text, with any copyright notice and NOTICE. */
  text: string
}

export declare const WITHIN: { name: string; in: string[]; licence: string; url: string; notice: string; file: string }[]
export declare function licences(root?: string): Licence[]
export declare function packageOf(id: string): string | null
