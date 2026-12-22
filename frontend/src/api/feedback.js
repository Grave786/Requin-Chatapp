import axios from "axios";
import { host } from "../utilis/APIRoutes";

export async function submitFeedback({
  conversationType = "",
  conversationId = "",
  type = "comments",
  message = "",
  files = [],
} = {}) {
  const formData = new FormData();
  formData.append("conversationType", conversationType);
  formData.append("conversationId", conversationId);
  formData.append("category", type);
  formData.append("message", message);

  for (const file of files || []) {
    formData.append("files", file);
  }

  const res = await axios.post(`${host}/api/messages/feedback`, formData);
  return res.data;
}
