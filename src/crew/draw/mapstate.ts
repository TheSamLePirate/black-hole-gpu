// The system map's state, kept by the console whether its view is here or not (out of draw/system.ts as it was).
import { defaultCamera, type MapCamera } from "../sys3d/camera";
import type { Focus } from "../sys3d/scene";

export interface SystemMapState {
  cam: MapCamera;
  focus: Focus;
  /** the prediction scrolled ahead [s] */
  ahead: number;
}
export const defaultMapState = (): SystemMapState => ({ cam: defaultCamera(), focus: "body", ahead: 0 });
