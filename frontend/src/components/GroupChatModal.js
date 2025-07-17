import React, { useState } from "react";
import { Modal, Button, Input, Form, Tag, Checkbox, message, Spin } from "antd";
import axios from "axios";
import { Tooltip as ReactTooltip } from "react-tooltip";
import { FaUsers } from "react-icons/fa6";
import "tailwindcss/tailwind.css";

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

      const { data } = await axios.post("http://localhost:5000/api/chat/create",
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
        `http://localhost:5000/api/auth/getUsers?search=${query}`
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
    <div className="cursor-pointer flex flex-col gap-25">
      <div className="cursor-pointer flex flex-col gap-1">
        <button className="text-black ml-2"
          onClick={showModal}
          data-tooltip-id="groupChatTooltip"
          data-tooltip-content="Create Groups"
        >
          <FaUsers fontSize="30px" className="cursor-pointer" />
        </button>
        <span className='text-black cursor-pointer self-center text-sm text-shadow-sm'>
          Groups
        </span>
      </div>

      <ReactTooltip id="groupChatTooltip" place="top" effect="solid" />

      <Modal
        title={
          <span className="text-xl font-semibold">Create a Group Chat</span>
        }
        visible={isModalVisible}
        onOk={handleOk}
        onCancel={handleCancel}
        okText="Create"
        cancelText="Cancel"
        className="bg-opacity-0 backdrop-blur-lg bg-white rounded-lg"
        footer={[
          <Button
            key="cancel"
            onClick={handleCancel}
            className="bg-gray-300 text-gray-700 rounded-lg px-5 py-2 hover:bg-gray-400 focus:outline-none text-lg"
          >
            Cancel
          </Button>,
          <Button
            key="create"
            onClick={handleOk}
            className="bg-green-500 text-white rounded-lg px-5 py-2 hover:bg-green-600 focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-offset-2 text-lg"
          >
            {loading ? <Spin size="small" /> : "Create Group"}
          </Button>,
        ]}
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
            label="Group Name"
            name="chatName"
            rules={[{ required: true, message: "Please input the group name!" }]}
          >
            <Input
              placeholder="Group Name"
              onChange={(e) => setGroupChatName(e.target.value)}
              className="bg-gray-600 text-white rounded-md p-3 focus:outline-none focus:ring-2 focus:ring-green-500 focus:text-black placeholder-gray-300"
            />
          </Form.Item>


          <Form.Item
            label={<span className="text-lg font-semibold">Participants</span>}
            name="users"
            rules={[{ required: true, message: "Please add participants!" }]}
          >
            <Input
              placeholder="Search and add participants"
              onChange={(e) => handleSearch(e.target.value)}
              className="bg-gray-600 text-black rounded-md p-3 focus:outline-none  focus:ring-2 focus:ring-green-500 text-lg placeholder-gray-300"
            />
          </Form.Item>

          {/* Display selected users as tags */}
          <div style={{ marginBottom: "1rem" }}>
            {selectUsers.map((user) => (
              <Tag
                key={user._id}
                closable
                onClose={() => handleRemoveUser(user)}
                className="bg-gray-800 text-white m-1 text-lg"
              >
                {user.username}
              </Tag>
            ))}
          </div>

          {loading ? (
            <div>Loading...</div>
          ) : (
            searchResult?.map((user) => (
              <div
                key={user._id}
                className={`flex justify-between items-center bg-white bg-opacity-10 p-3 rounded-lg hover:bg-opacity-20 transition ease-in-out duration-300 ${selectUsers.some((u) => u._id === user._id)
                    ? "bg-opacity-20"
                    : ""
                  }`}
              >
                <span className="text-black text-lg">{user.username}</span>
                <Checkbox
                  checked={selectUsers.some((u) => u._id === user._id)}
                  onChange={(e) => handleSelectUser(user, e.target.checked)}
                  className="text-green-500"
                />
              </div>
            ))
          )}
        </Form>
      </Modal>
    </div>
  );
};

export default GroupChatModal;
