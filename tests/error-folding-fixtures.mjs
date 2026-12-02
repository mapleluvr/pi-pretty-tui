// Exact user-supplied AnyRouter failures; terminal wrapping is presentation only.
export const anyRouterRequestIds = [
  "20261119200219753239291lL9Hj67L",
  "20261119200223113553769UPZJTN84",
  "20261119200226480890209PFmHvyP9",
  "20261119200229832066673EJhIddxI",
];
export const anyRouterErrors = anyRouterRequestIds.map((id) =>
  `AnyRouter API error (500): {"message":"当前模型 gpt-6-astra 负载已经达到上限，请稍后重试 (request id: ${id})","type":"new_api_error","param":"","code":"get_channel_failed"}`,
);
