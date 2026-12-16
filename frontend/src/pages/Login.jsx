
import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Eye,
  EyeOff,
  User,
  Lock,
  Check,
  ArrowRight,
} from 'lucide-react';
import { toast } from 'react-toastify';
import axios from "axios";
import { loginRoute, fetchingCurrentUserDetails } from '../utilis/APIRoutes';
import { hasActiveSession, saveAuthSession } from '../utilis/authStorage';
import { TextField, Button } from '../components/ui';
import AuthShell from '../components/auth/AuthShell';

function Login() {

  const navigate = useNavigate();
  const [values, setValues] = useState({
    username: "",
    password: "",
  });
  const [userRole, setUserRole] = useState();
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({ username: "", password: "" });
  const [shake, setShake] = useState(false);
  const [caps, setCaps] = useState(false);

  const identifierRef = useRef(null);
  const passwordRef = useRef(null);
  const shakeTimerRef = useRef(null);

  const toastOptions = {
    position: "top-right",
    autoClose: 5000,
    pauseOnHover: true,
    draggable: true,
    theme: "colored",
  };

  useEffect(() => {
    if (hasActiveSession()) {
      navigate("/");
      return;
    }
    if (values.username) {
      passwordRef.current?.focus();
    } else {
      identifierRef.current?.focus();
    }
    return () => {
      if (shakeTimerRef.current) clearTimeout(shakeTimerRef.current);
    };
  }, [navigate]);

  const triggerShake = () => {
    if (shakeTimerRef.current) clearTimeout(shakeTimerRef.current);
    setShake(false);
    requestAnimationFrame(() => {
      setShake(true);
      shakeTimerRef.current = setTimeout(() => {
        setShake(false);
      }, 500);
    });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isSubmitting) return;

    const nextErrors = {
      username: values.username.trim() === "" ? "Enter your email or employee ID" : "",
      password: values.password === "" ? "Enter your password" : "",
    };
    if (nextErrors.username || nextErrors.password) {
      setFieldErrors(nextErrors);
      triggerShake();
      return;
    }

    if (handleValidation()) {
      const { username, password } = values;
      setIsSubmitting(true);
      try {
        const { data } = await axios.post(loginRoute, {
          email: username,
          username,
          password,
        });
        if (data.status === 400) {
          toast.error(data.msg, toastOptions);
          triggerShake();
        }
        if (data.status === 200) {
          saveAuthSession({
            userId: data.data._id,
            token: data.token,
            remember: rememberMe,
          });
          
          // Fetch user role immediately after logging in
          const response = await axios.get(`${fetchingCurrentUserDetails}/${data.data._id}`);
          setUserRole(response.data.user.role);

          // Navigate based on user role
          if (response.data.user.role === "user") {
            navigate("/");
          } else if (response.data.user.role === "admin") {
            navigate("/admin-panel");
          }
        }
      } catch (error) {
        const msg =
          error?.response?.data?.msg ||
          error?.response?.data?.message ||
          "An error occurred. Please try again.";
        toast.error(msg, toastOptions);
        triggerShake();
      } finally {
        setIsSubmitting(false);
      }
    }
  };

  const handleValidation = () => {
    const { username, password } = values;
    if (password === "") {
      toast.error("Password is required", toastOptions);
      return false;
    } else if (username === "") {
      toast.error("Username is required", toastOptions);
      return false;
    }
    return true;
  };

  const handleChange = (event) => {
    const { name, value } = event.target;
    setValues({ ...values, [name]: value });
    if (fieldErrors[name]) {
      setFieldErrors((prev) => ({ ...prev, [name]: "" }));
    }
  };

  return (
    <AuthShell backTo="/" backLabel="Back to home">
      <form
        onSubmit={handleSubmit}
        noValidate
        className={`w-full rounded-2xl border border-rq-line bg-rq-sidebar p-8 shadow-xl rq-rise ${
          shake ? "rq-shake" : ""
        }`}
      >
        <h1 className="text-3xl font-bold text-rq-text">Welcome back</h1>
        <p className="text-rq-muted mt-1 mb-7 text-sm">
          Sign in to your Requin Chat workspace
        </p>

        <div className="space-y-5">
          <div className="rq-rise" style={{ animationDelay: "120ms" }}>
            <TextField
              id="login-identifier"
              inputRef={identifierRef}
              label="Email or Employee ID"
              name="username"
              icon={User}
              placeholder="name@requinsolutions.com or REQ123"
              autoComplete="username"
              value={values.username}
              onChange={handleChange}
              error={fieldErrors.username}
            />
          </div>

          <div className="rq-rise" style={{ animationDelay: "180ms" }}>
            <TextField
              id="login-password"
              inputRef={passwordRef}
              label="Password"
              name="password"
              icon={Lock}
              type={showPassword ? "text" : "password"}
              placeholder="Enter your password"
              autoComplete="current-password"
              value={values.password}
              onChange={handleChange}
              onKeyUp={(e) =>
                setCaps(
                  Boolean(
                    e.getModifierState && e.getModifierState("CapsLock")
                  )
                )
              }
              hint={caps ? "Caps Lock is on" : undefined}
              error={fieldErrors.password}
              rightSlot={
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="p-1.5 rounded-lg text-rq-faint hover:text-rq-text hover:bg-rq-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rq-accent transition"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              }
            />
          </div>

          <label className="flex items-center gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="sr-only peer"
            />
            <span
              aria-hidden="true"
              className={`h-5 w-5 rounded-md border flex items-center justify-center transition peer-focus-visible:ring-2 peer-focus-visible:ring-rq-accent ${
                rememberMe
                  ? "bg-rq-accent border-rq-accent text-white"
                  : "bg-rq-elevated border-rq-line text-transparent"
              }`}
            >
              <Check className="h-3.5 w-3.5" />
            </span>
            <span className="text-sm text-rq-muted">Remember me</span>
          </label>

          <Button
            type="submit"
            size="lg"
            fullWidth
            loading={isSubmitting}
            loadingText="Signing in..."
            icon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
          >
            Sign in
          </Button>

          <p className="text-center text-sm text-rq-muted">
            Need help signing in? Contact HR or IT support.
          </p>
        </div>
      </form>
    </AuthShell>
  );
}

export default Login;

