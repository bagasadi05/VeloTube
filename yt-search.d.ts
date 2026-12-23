declare module 'yt-search' {
  export interface YtsAuthor {
    name?: string;
    url?: string;
  }

  export interface YtsVideoResult {
    videoId?: string;
    title?: string;
    url?: string;
    description?: string;
    seconds?: number;
    timestamp?: string;
    duration?: { seconds?: number; timestamp?: string };
    views?: number;
    ago?: string;
    uploadDate?: string;
    author?: YtsAuthor;
  }

  export interface YtsSearchResult {
    videos: YtsVideoResult[];
  }

  export interface YtsPlaylistResult {
    title?: string;
    author?: YtsAuthor;
    videos: YtsVideoResult[];
  }

  function yts(query: string): Promise<YtsSearchResult>;
  function yts(options: { videoId: string }): Promise<YtsVideoResult>;
  function yts(options: { listId: string }): Promise<YtsPlaylistResult>;
  export default yts;
}
