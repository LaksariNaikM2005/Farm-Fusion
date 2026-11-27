import express from "express";
import {
  getWeather,
  getMarketPrices,
  getSchemes,
  getNews,
  getExperts,
} from "../controllers/external.controller.js";

const router = express.Router();

router.get("/weather", getWeather);
router.get("/market-prices", getMarketPrices);
router.get("/schemes", getSchemes);
router.get("/news", getNews);
router.get("/experts", getExperts);

export default router;
