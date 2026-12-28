
import React, { useEffect, useState, useCallback } from "react";
import {
  Container,
  Card,
  CardContent,
  Typography,
  Button,
  CircularProgress,
  Box,
  Stack,
  Chip,
} from "@mui/material";

import RefreshIcon from "@mui/icons-material/Refresh";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import FormatQuoteIcon from "@mui/icons-material/FormatQuote";

const COLORS = [
  "#8b5cf6",
  "#0ea5e9",
  "#10b981",
  "#f43f5e",
  "#f59e0b",
];

export default function App() {
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [accent, setAccent] = useState(COLORS[0]);

  const fetchMessage = useCallback(async () => {
    setLoading(true);
    setError(false);

    try {
      const res = await fetch("/api/messages");

      if (!res.ok) {
        throw new Error("Failed to fetch message");
      }

      const data = await res.json();

      if (typeof data.message !== "string") {
        throw new Error("Invalid response from server");
      }

      setMessage(data.message);
      setAccent(COLORS[Math.floor(Math.random() * COLORS.length)]);
    } catch {
      setMessage("Oops! Something went wrong. Please try again.");
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMessage();
  }, [fetchMessage]);

  return (
    <Box
      sx={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        py: 5,
        px: 2,
        background:
          "radial-gradient(circle at 10% 10%, #ede9fe 0%, transparent 35%), radial-gradient(circle at 90% 90%, #e0f2fe 0%, transparent 35%), linear-gradient(135deg, #fafaff, #f5f7ff)",
      }}
    >
      <Container maxWidth="sm">
        <Stack spacing={4} alignItems="center">

          {/* Header */}
          <Stack spacing={1.5} alignItems="center">

            <Box
              sx={{
                width: 68,
                height: 68,
                borderRadius: "22px",
                display: "grid",
                placeItems: "center",
                background:
                  "linear-gradient(135deg, #8b5cf6, #6366f1)",
                boxShadow: "0 12px 30px rgba(139,92,246,0.25)",
              }}
            >
              <AutoAwesomeIcon
                sx={{ fontSize: 34, color: "#fff" }}
              />
            </Box>

            <Typography
              variant="h3"
              sx={{
                fontWeight: 800,
                letterSpacing: "-1.5px",
                color: "#1e1b4b",
                textAlign: "center",
                fontSize: { xs: "2rem", sm: "2.7rem" },
              }}
            >
              Random Messages
            </Typography>

            <Typography
              sx={{
                color: "#64748b",
                textAlign: "center",
                fontSize: "1rem",
              }}
            >
              A little inspiration, one message at a time.
            </Typography>

            <Chip
              icon={
                <AutoAwesomeIcon
                  sx={{ fontSize: "16px !important" }}
                />
              }
              label="YOUR DAILY DOSE OF POSITIVITY"
              size="small"
              sx={{
                mt: 1,
                color: "#7c3aed",
                background: "#ede9fe",
                border: "1px solid #ddd6fe",
                fontWeight: 700,
                letterSpacing: 0.7,
                height: 30,
              }}
            />
          </Stack>

          {/* Message Card */}
          <Card
            elevation={0}
            sx={{
              width: "100%",
              minHeight: 280,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              position: "relative",
              overflow: "hidden",
              borderRadius: "28px",
              background: "rgba(255,255,255,0.92)",
              border: "1px solid #e9e7f5",
              boxShadow:
                "0 20px 60px rgba(99,102,241,0.09)",
              transition: "all 0.35s ease",
              "&:hover": {
                transform: "translateY(-4px)",
                boxShadow:
                  "0 25px 65px rgba(99,102,241,0.15)",
              },
            }}
          >
            <Box
              sx={{
                position: "absolute",
                top: 0,
                left: 0,
                width: "100%",
                height: 5,
                background:
                  `linear-gradient(90deg, ${accent}, #c084fc)`,
              }}
            />

            <CardContent
              sx={{
                width: "100%",
                p: { xs: 3, sm: 5 },
                textAlign: "center",
              }}
            >
              <Box
                sx={{
                  width: 65,
                  height: 65,
                  mx: "auto",
                  mb: 3,
                  borderRadius: "20px",
                  display: "grid",
                  placeItems: "center",
                  background: `${accent}15`,
                }}
              >
                <FormatQuoteIcon
                  sx={{
                    fontSize: 42,
                    color: accent,
                  }}
                />
              </Box>

              {loading ? (
                <Stack alignItems="center" spacing={2}>
                  <CircularProgress
                    size={38}
                    thickness={4}
                    sx={{ color: accent }}
                  />

                  <Typography sx={{ color: "#64748b" }}>
                    Finding something special...
                  </Typography>
                </Stack>
              ) : (
                <Typography
                  key={message}
                  sx={{
                    color: error ? "#dc2626" : "#334155",
                    fontSize: {
                      xs: "1.3rem",
                      sm: "1.75rem",
                    },
                    fontWeight: 600,
                    lineHeight: 1.6,
                    animation: "fadeIn 0.5s ease",
                    "@keyframes fadeIn": {
                      from: {
                        opacity: 0,
                        transform: "translateY(12px)",
                      },
                      to: {
                        opacity: 1,
                        transform: "translateY(0)",
                      },
                    },
                  }}
                >
                  {message || "Ready for a little inspiration?"}
                </Typography>
              )}
            </CardContent>
          </Card>

          {/* Refresh Button */}
          <Button
            variant="contained"
            disabled={loading}
            onClick={fetchMessage}
            startIcon={<RefreshIcon />}
            sx={{
              px: 4,
              py: 1.8,
              borderRadius: "14px",
              textTransform: "none",
              fontSize: "1rem",
              fontWeight: 700,
              color: "#fff",
              background:
                "linear-gradient(135deg, #6366f1, #a855f7)",
              boxShadow:
                "0 8px 25px rgba(99,102,241,0.25)",
              transition: "all 0.3s ease",

              "&:hover": {
                background:
                  "linear-gradient(135deg, #4f46e5, #9333ea)",
                transform: "translateY(-3px)",
                boxShadow:
                  "0 12px 30px rgba(99,102,241,0.35)",
              },

              "&:disabled": {
                color: "#ffffffaa",
                background: "#a5b4fc",
              },
            }}
          >
            {loading ? "Refreshing..." : "Generate New Message"}
          </Button>

          {/* Footer */}
          <Typography
            sx={{
              color: "#94a3b8",
              fontSize: "0.85rem",
              textAlign: "center",
              fontWeight: 500,
            }}
          >
            ✨ Stay positive. Keep growing. Keep shining.
          </Typography>

        </Stack>
      </Container>
    </Box>
  );
}
