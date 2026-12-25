import { deliveryRouter } from "./delivery";
import { endpointRouter } from "./endpoint";

export default {
  endpoint: endpointRouter,
  delivery: deliveryRouter,
};
