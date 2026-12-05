export type ChannelVideo = { id: string; title: string; date: string; privacy: string; views: string };
export type ChannelPage = { channel: string; videos: ChannelVideo[]; next: string; total: number };

export const youtubePrivacy: Record<string, string> = { public: "Público", unlisted: "No listado", private: "Privado" };
