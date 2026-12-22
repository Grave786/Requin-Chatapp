import { useEffect, useState } from "react";
import { Keyboard, Platform } from "react-native";

export default function useKeyboardInset() {
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    const showEvent =
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent =
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";

    const onShow = (e) => {
      const h = Number(e?.endCoordinates?.height || 0);
      setKeyboardHeight(h > 0 ? h : 0);
    };

    const onHide = () => {
      setKeyboardHeight(0);
    };

    const onChangeFrame = (e) => {
      const h = Number(e?.endCoordinates?.height || 0);
      if (Number.isFinite(h)) {
        setKeyboardHeight(Math.max(0, h));
      }
    };

    const subs = [
      Keyboard.addListener(showEvent, onShow),
      Keyboard.addListener(hideEvent, onHide),
    ];

    if (Platform.OS === "android") {
      subs.push(Keyboard.addListener("keyboardDidChangeFrame", onChangeFrame));
    }

    return () => {
      subs.forEach((s) => s?.remove?.());
    };
  }, []);

  return keyboardHeight;
}
