import { handlers as authHandlers } from "./auth";
import { handlers as videosHandlers } from "./videos";
import { handlers as categoriesHandlers } from "./categories";
import { handlers as channelsHandlers } from "./channels";
import { handlers as commentsHandlers } from "./comments";
import { handlers as seedHandlers } from "./_seed";

export const handlers = [
  ...authHandlers,
  ...videosHandlers,
  ...categoriesHandlers,
  ...channelsHandlers,
  ...commentsHandlers,
  ...seedHandlers,
];
