import axios from "axios";
import { host } from "../utilis/APIRoutes";

export async function submitFeedback({
  type = "comments",
  message = "",
  files = [],
  context = {},
} = {}) {
  const formData = new FormData();
  formData.append("type", type);
  formData.append("message", message);
  formData.append("context", JSON.stringify(context));

  for (const file of files || []) {
    formData.append("files", file);
  }

  const res = await axios.post(`${host}/api/feedback`, formData);
  return res.data;
}
