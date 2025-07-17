export const UnreadNotificationFunc = (notifications) => {
    return notifications.filter((n) => n.isRead === false)
}

