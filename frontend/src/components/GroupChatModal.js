import React, { useState } from "react";
import { Form, message } from "antd";
import { Users, Check, X } from "lucide-react";
import axios from "axios";
import { host } from "../utilis/APIRoutes";
import { ModalShell, Avatar, Spinner, EmptyState } from "./ui";

const GroupChatModal = ({ userDetails }) => {
  const [isModalVisible, setIsModalVisible] = useState(false);
  const [groupChatName, setGroupChatName] = useState("");
  const [selectUsers, setSelectUsers] = useState([]);
  const [search, setSearch] = useState("");
  const [searchResult, setSearchResult] = useState([]);
  const [loading, setLoading] = useState(false);
  const [updatedGroupChat, setUpdatedGroupChat] = useState()
  const [form] = Form.useForm();

  // console.log("updatedGroupChat", updatedGroupChat);

  // Show modal
  const showModal = () => {
    setIsModalVisible(true);
  };

  // Handle form submission
  const handleOk = async () => {
    try {

      await form.validateFields();
      const requestBody = {
        chatName: groupChatName,
        users: [...selectUsers.map((user) => user._id), userDetails._id],
        groupAdmin: userDetails._id,
      };

      const { data } = await axios.post(`${host}/api/chat/create`,
        requestBody
      );

      if (data.success) {
        message.success(data.message);
        // const newGroupChat = data.groupChat;
        // const updatedGroups = [...groupChats, newGroupChat];

        setIsModalVisible(false);
        setGroupChatName("");
        setSelectUsers([]);
        form.resetFields();
      } else {
        message.error(data.message);
      }
    } catch (error) {
      //console.error("Error creating group chat:", error);
      message.error("Failed to create group chat. Please try again.");
    }
  };

  // Handle modal cancel
  const handleCancel = () => {
    setIsModalVisible(false);
    setGroupChatName("");
    setSelectUsers([]);
    form.resetFields();
  };

  // Handle user search
  const handleSearch = async (query) => {
    setSearch(query);
    if (!query) {
      setSearchResult([]);
      return;
    }
    try {
      setLoading(true);
      const { data } = await axios.get(
        `${host}/api/auth/getUsers?search=${query}`
      );
      setSearchResult(data.filter((item) => item._id !== userDetails._id));
      setLoading(false);
    } catch (error) {
      //console.error("Error fetching search results:", error);
      setLoading(false);
    }
  };

  // Handle user selection using checkboxes
  const handleSelectUser = (user, checked) => {
    if (checked) {

      if (selectUsers.some((u) => u._id === user._id)) {
        message.error(`${user.username} is already added as a participant.`);
        return false;
      }
      setSelectUsers([...selectUsers, user]);
    } else {
      setSelectUsers(selectUsers.filter((u) => u._id !== user._id));
    }
  };

  // Handle removing a selected user
  const handleRemoveUser = (user) => {
    setSelectUsers(selectUsers.filter((u) => u._id !== user._id));
  };

  return (
    <div>
      <button
        type="button"
        onClick={showModal}
        title="Create Group"
        className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium bg-rq-elevated border border-rq-line text-rq-text hover:bg-rq-hover transition"
      >
        <Users size={14} />
        <span>New</span>
      </button>

      <ModalShell
        open={isModalVisible}
        onClose={handleCancel}
        title="Create a Group Chat"
        footer={
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleCancel}
              className="bg-rq-elevated text-rq-text border border-rq-line rounded-lg px-4 py-2 text-sm font-medium hover:bg-rq-hover transition"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleOk}
              disabled={loading}
              className="inline-flex items-center gap-2 bg-rq-accent text-white rounded-lg px-4 py-2 text-sm font-medium disabled:opacity-50 transition"
            >
              {loading ? <Spinner size={16} /> : "Create Group"}
            </button>
          </div>
        }
      >
        <Form
          form={form}
          layout="vertical"
          name="group_chat_form"
          initialValues={{
            chatName: "",
            users: "",
          }}
        >
          <Form.Item
            label={<span className="block text-sm text-rq-muted mb-1">Group Name</span>}
            name="chatName"
            rules={[{ required: true, message: "Please input the group name!" }]}
          >
            <input
              type="text"
              placeholder="Group Name"
              onChange={(e) => setGroupChatName(e.target.value)}
              className="h-10 w-full rounded-lg bg-rq-elevated border border-rq-line px-3 text-sm text-rq-text placeholder:text-rq-faint focus:border-rq-accent focus:outline-none"
            />
          </Form.Item>

          <Form.Item
            label={<span className="block text-sm text-rq-muted mb-1">Participants</span>}
            name="users"
            rules={[{ required: true, message: "Please add participants!" }]}
          >
            <input
              type="text"
              placeholder="Search and add participants"
              onChange={(e) => handleSearch(e.target.value)}
              className="h-10 w-full rounded-lg bg-rq-elevated border border-rq-line px-3 text-sm text-rq-text placeholder:text-rq-faint focus:border-rq-accent focus:outline-none"
            />
          </Form.Item>

          {selectUsers.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mb-3">
              {selectUsers.map((user) => (
                <span
                  key={user._id}
                  className="inline-flex items-center gap-1.5 bg-rq-accent-soft text-rq-accent rounded-full px-2.5 py-1 text-xs font-medium"
                >
                  <span>{user.username}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveUser(user)}
                    aria-label={`Remove ${user.username}`}
                    className="hover:opacity-75"
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          )}

          {loading ? (
            <div className="flex justify-center py-4">
              <Spinner />
            </div>
          ) : searchResult?.length === 0 && search ? (
            <EmptyState icon={Users} title="No users found" />
          ) : (
            <div className="space-y-1 max-h-56 overflow-y-auto rq-scroll">
              {searchResult?.map((user) => {
                const isSelected = selectUsers.some((u) => u._id === user._id);
                return (
                  <div
                    key={user._id}
                    onClick={() => handleSelectUser(user, !isSelected)}
                    className={`flex items-center justify-between px-3 py-2 rounded-lg cursor-pointer transition ${
                      isSelected
                        ? "bg-rq-accent-soft text-rq-text"
                        : "hover:bg-rq-hover text-rq-text"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar src={user.profilePicture} name={user.username} size={30} />
                      <span className="text-sm truncate">{user.username}</span>
                    </div>
                    {isSelected && <Check size={16} className="text-rq-accent shrink-0" />}
                  </div>
                );
              })}
            </div>
          )}
        </Form>
      </ModalShell>
    </div>
  );
};

export default GroupChatModal;
