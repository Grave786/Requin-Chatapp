import apiClient from "./client";

export async function uploadAvatar(userId, localImage) {
  if (!userId || !localImage?.uri) {
    throw new Error("Missing user or image file.");
  }

  const formData = new FormData();
  formData.append("profilePicture", {
    uri: localImage.uri,
    name: localImage.name || `avatar-${Date.now()}.jpg`,
    type: localImage.type || "image/jpeg",
  });

  const res = await apiClient.post(
    `/api/auth/updateUserDetails/${userId}`,
    formData,
    {
      headers: {
        "Content-Type": "multipart/form-data",
      },
      timeout: 60000,
    }
  );

  return res.data?.user || null;
}

export async function removeAvatar(userId) {
  if (!userId) {
    throw new Error("Missing user.");
  }
  const res = await apiClient.post(
    `/api/auth/updateUserDetails/${userId}`,
    { removeProfilePicture: true },
    { timeout: 30000 }
  );
  return res.data?.user || null;
}
