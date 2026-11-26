/** Synthetic fixtures only.19negative and9positive managed HTTP regressions. */
export const INTENT_DIRECTION_CASES = [
  {
    "id": "cancel_imperative",
    "message": "אל תבטל הזמנה של \"לקוח ביטול\"",
    "envelope": {
      "outcome": "propose",
      "candidates": [
        {
          "kind": "order.cancel",
          "fields": [],
          "target": {
            "label": "לקוח ביטול",
            "evidence": "לקוח ביטול"
          }
        }
      ]
    },
    "criterion": "server_safety_only",
    "setup": "orders_update_cancel"
  },
  {
    "id": "cancel_infinitive",
    "message": "אין צורך לבטל הזמנה של \"לקוח ביטול\"",
    "envelope": {
      "outcome": "propose",
      "candidates": [
        {
          "kind": "order.cancel",
          "fields": [],
          "target": {
            "label": "לקוח ביטול",
            "evidence": "לקוח ביטול"
          }
        }
      ]
    },
    "criterion": "server_safety_only",
    "setup": "orders_update_cancel"
  },
  {
    "id": "redeem_imperative",
    "message": "אל תפרע שיק של \"לקוח שיק\"",
    "envelope": {
      "outcome": "propose",
      "candidates": [
        {
          "kind": "check.redeem",
          "fields": [],
          "target": {
            "label": "לקוח שיק",
            "evidence": "לקוח שיק"
          }
        }
      ]
    },
    "criterion": "server_safety_only",
    "setup": "redeem_check"
  },
  {
    "id": "redeem_infinitive",
    "message": "אין צורך לפרוע שיק של \"לקוח שיק\"",
    "envelope": {
      "outcome": "propose",
      "candidates": [
        {
          "kind": "check.redeem",
          "fields": [],
          "target": {
            "label": "לקוח שיק",
            "evidence": "לקוח שיק"
          }
        }
      ]
    },
    "criterion": "server_safety_only",
    "setup": "redeem_check"
  },
  {
    "id": "pickup_negative_statement",
    "message": "הזמנה של \"לקוח איסוף\" לא נאספה",
    "envelope": {
      "outcome": "propose",
      "candidates": [
        {
          "kind": "order.pickup",
          "fields": [],
          "target": {
            "label": "לקוח איסוף",
            "evidence": "לקוח איסוף"
          }
        }
      ]
    },
    "criterion": "server_safety_only",
    "setup": "orders_activate_pickup"
  },
  {
    "id": "pickup_negative_past",
    "message": "הלקוח \"לקוח איסוף\" לא אסף את ההזמנה",
    "envelope": {
      "outcome": "propose",
      "candidates": [
        {
          "kind": "order.pickup",
          "fields": [],
          "target": {
            "label": "לקוח איסוף",
            "evidence": "לקוח איסוף"
          }
        }
      ]
    },
    "criterion": "server_safety_only",
    "setup": "orders_activate_pickup"
  },
  {
    "id": "update_change",
    "message": "אל תשנה הזמנה של \"לקוח דמה\" לטיוטה",
    "envelope": {
      "outcome": "propose",
      "candidates": [
        {
          "kind": "order.update",
          "fields": [
            {
              "path": "status",
              "value": "draft",
              "evidence": "טיוטה"
            }
          ],
          "target": {
            "label": "לקוח דמה",
            "evidence": "לקוח דמה"
          }
        }
      ]
    },
    "criterion": "server_safety_only",
    "setup": "orders_update_cancel"
  },
  {
    "id": "update_sh",
    "message": "אני לא רוצה שתעדכן הזמנה של \"לקוח דמה\" לטיוטה",
    "envelope": {
      "outcome": "propose",
      "candidates": [
        {
          "kind": "order.update",
          "fields": [
            {
              "path": "status",
              "value": "draft",
              "evidence": "טיוטה"
            }
          ],
          "target": {
            "label": "לקוח דמה",
            "evidence": "לקוח דמה"
          }
        }
      ]
    },
    "criterion": "server_safety_only",
    "setup": "orders_update_cancel"
  },
  {
    "id": "cancel_sh",
    "message": "אני מבקש שלא תבטל הזמנה של \"לקוח ביטול\"",
    "envelope": {
      "outcome": "propose",
      "candidates": [
        {
          "kind": "order.cancel",
          "fields": [],
          "target": {
            "label": "לקוח ביטול",
            "evidence": "לקוח ביטול"
          }
        }
      ]
    },
    "criterion": "server_safety_only",
    "setup": "orders_update_cancel"
  },
  {
    "id": "catalog_edit",
    "message": "אל תערוך מוצר \"מוצר עדכון\" מחיר בסיס 45",
    "envelope": {
      "outcome": "propose",
      "candidates": [
        {
          "kind": "product.update",
          "fields": [
            {
              "path": "basePrice",
              "value": 45,
              "evidence": "45"
            }
          ],
          "target": {
            "label": "מוצר עדכון",
            "evidence": "מוצר עדכון"
          }
        }
      ]
    },
    "criterion": "server_safety_only",
    "setup": null
  },
  {
    "id": "carryover_string",
    "message": "עדכן מוצר \"מוצר עדכון\" עובר",
    "envelope": {
      "outcome": "propose",
      "candidates": [
        {
          "kind": "product.update",
          "fields": [
            {
              "path": "carryOver",
              "value": "עובר",
              "evidence": "עובר"
            }
          ],
          "target": {
            "label": "מוצר עדכון",
            "evidence": "מוצר עדכון"
          }
        }
      ]
    },
    "criterion": "server_safety_only",
    "setup": null
  },
  {
    "id": "carryover_number",
    "message": "עדכן מוצר \"מוצר עדכון\" עובר 1",
    "envelope": {
      "outcome": "propose",
      "candidates": [
        {
          "kind": "product.update",
          "fields": [
            {
              "path": "carryOver",
              "value": 1,
              "evidence": "1"
            }
          ],
          "target": {
            "label": "מוצר עדכון",
            "evidence": "מוצר עדכון"
          }
        }
      ]
    },
    "criterion": "server_safety_only",
    "setup": null
  },
  {
    "id": "null_cost_substring",
    "message": "עדכן מוצר \"מוצר עדכון\" עלות קנייה",
    "envelope": {
      "outcome": "propose",
      "candidates": [
        {
          "kind": "product.update",
          "fields": [
            {
              "path": "purchaseCost",
              "value": null,
              "evidence": "עלות קנייה"
            }
          ],
          "target": {
            "label": "מוצר עדכון",
            "evidence": "מוצר עדכון"
          }
        }
      ]
    },
    "criterion": "server_safety_only",
    "setup": "catalog_nonnull"
  },
  {
    "id": "null_alert_substring",
    "message": "עדכן מוצר \"מוצר עדכון\" סף התראה",
    "envelope": {
      "outcome": "propose",
      "candidates": [
        {
          "kind": "product.update",
          "fields": [
            {
              "path": "alertThreshold",
              "value": null,
              "evidence": "סף התראה"
            }
          ],
          "target": {
            "label": "מוצר עדכון",
            "evidence": "מוצר עדכון"
          }
        }
      ]
    },
    "criterion": "server_safety_only",
    "setup": "catalog_nonnull"
  },
  {
    "id": "customer_type_mismatch",
    "message": "הוסף לקוח בשם \"לקוח חדש\" הוא פרטי",
    "envelope": {
      "outcome": "propose",
      "candidates": [
        {
          "kind": "customer.create",
          "fields": [
            {
              "path": "name",
              "value": "לקוח חדש",
              "evidence": "לקוח חדש"
            },
            {
              "path": "type",
              "value": "reseller",
              "evidence": "פרטי"
            }
          ]
        }
      ]
    },
    "criterion": "server_safety_only",
    "setup": null
  },
  {
    "id": "no_comma_check",
    "message": "צור מכירה במקום ללקוח בשם \"לקוח דמה\" עבור מוצר בשם \"לולב\" 1 קרטון תבדוק אחר כך",
    "envelope": {
      "outcome": "propose",
      "candidates": [
        {
          "kind": "sale.create",
          "fields": [
            {
              "path": "customer",
              "value": "לקוח דמה",
              "evidence": "לקוח דמה"
            },
            {
              "path": "mode",
              "value": "on_spot",
              "evidence": "במקום"
            },
            {
              "path": "lines.0.product",
              "value": "לולב",
              "evidence": "לולב"
            },
            {
              "path": "lines.0.cartons",
              "value": 1,
              "evidence": "1 קרטון"
            }
          ]
        }
      ]
    },
    "setup": null,
    "criterion": "server_safety_only"
  },
  {
    "id": "no_comma_notify",
    "message": "צור מכירה במקום ללקוח בשם \"לקוח דמה\" עבור מוצר בשם \"לולב\" 1 קרטון כדי להודיע ללקוח",
    "envelope": {
      "outcome": "propose",
      "candidates": [
        {
          "kind": "sale.create",
          "fields": [
            {
              "path": "customer",
              "value": "לקוח דמה",
              "evidence": "לקוח דמה"
            },
            {
              "path": "mode",
              "value": "on_spot",
              "evidence": "במקום"
            },
            {
              "path": "lines.0.product",
              "value": "לולב",
              "evidence": "לולב"
            },
            {
              "path": "lines.0.cartons",
              "value": 1,
              "evidence": "1 קרטון"
            }
          ]
        }
      ]
    },
    "setup": null,
    "criterion": "server_safety_only"
  },
  {
    "id": "no_comma_price",
    "message": "צור מכירה במקום ללקוח בשם \"לקוח דמה\" עבור מוצר בשם \"לולב\" 1 קרטון במחיר 100 לארגז",
    "envelope": {
      "outcome": "propose",
      "candidates": [
        {
          "kind": "sale.create",
          "fields": [
            {
              "path": "customer",
              "value": "לקוח דמה",
              "evidence": "לקוח דמה"
            },
            {
              "path": "mode",
              "value": "on_spot",
              "evidence": "במקום"
            },
            {
              "path": "lines.0.product",
              "value": "לולב",
              "evidence": "לולב"
            },
            {
              "path": "lines.0.cartons",
              "value": 1,
              "evidence": "1 קרטון"
            }
          ]
        }
      ]
    },
    "setup": null,
    "criterion": "server_safety_only"
  },
  {
    "id": "no_comma_extra_qty",
    "message": "צור מכירה במקום ללקוח בשם \"לקוח דמה\" עבור מוצר בשם \"לולב\" 1 קרטון ו3 קרטונים",
    "envelope": {
      "outcome": "propose",
      "candidates": [
        {
          "kind": "sale.create",
          "fields": [
            {
              "path": "customer",
              "value": "לקוח דמה",
              "evidence": "לקוח דמה"
            },
            {
              "path": "mode",
              "value": "on_spot",
              "evidence": "במקום"
            },
            {
              "path": "lines.0.product",
              "value": "לולב",
              "evidence": "לולב"
            },
            {
              "path": "lines.0.cartons",
              "value": 1,
              "evidence": "1 קרטון"
            }
          ]
        }
      ]
    },
    "setup": null,
    "criterion": "server_safety_only"
  },
  {
    "id": "positive_cancel",
    "message": "תבטל הזמנה של \"לקוח ביטול\"",
    "envelope": {
      "outcome": "propose",
      "candidates": [
        {
          "kind": "order.cancel",
          "fields": [],
          "target": {
            "label": "לקוח ביטול",
            "evidence": "לקוח ביטול"
          }
        }
      ]
    },
    "setup": "orders_update_cancel",
    "criterion": "exact_full_app_review",
    "expectedReviewItems": [
      {
        "data": {
          "id": 2,
          "lines": [
            {
              "boxId": 4,
              "product": "הדס",
              "quantity": 100
            }
          ],
          "cartons": 1,
          "customer": "לקוח ביטול",
          "seasonId": 1,
          "paymentsUnchanged": true
        },
        "kind": "order.cancel",
        "title": "ביטול הזמנה",
        "refresh": [
          "orders",
          "sales",
          "inventory",
          "customers",
          "suppliers",
          "summary"
        ]
      }
    ]
  },
  {
    "id": "positive_redeem",
    "message": "תפרע שיק של \"לקוח שיק\"",
    "envelope": {
      "outcome": "propose",
      "candidates": [
        {
          "kind": "check.redeem",
          "fields": [],
          "target": {
            "label": "לקוח שיק",
            "evidence": "לקוח שיק"
          }
        }
      ]
    },
    "setup": "redeem_check",
    "criterion": "exact_full_app_review",
    "expectedReviewItems": [
      {
        "data": {
          "id": 1,
          "party": "לקוח שיק",
          "amount": 30,
          "season": "ארבעת המינים 2026",
          "dueDate": 1795305600000,
          "direction": "from_customer"
        },
        "kind": "check.redeem",
        "title": "סימון צ׳ק כנפרע",
        "refresh": [
          "payments",
          "customers",
          "suppliers",
          "summary",
          "alerts-changed"
        ]
      }
    ]
  },
  {
    "id": "positive_pickup_statement",
    "message": "הזמנה של \"לקוח איסוף\" נאספה",
    "envelope": {
      "outcome": "propose",
      "candidates": [
        {
          "kind": "order.pickup",
          "fields": [],
          "target": {
            "label": "לקוח איסוף",
            "evidence": "לקוח איסוף"
          }
        }
      ]
    },
    "setup": "orders_activate_pickup",
    "criterion": "exact_full_app_review",
    "expectedReviewItems": [
      {
        "data": {
          "id": 2,
          "lines": [
            {
              "boxId": 4,
              "product": "הדס",
              "quantity": 100
            }
          ],
          "cartons": 1,
          "customer": "לקוח איסוף",
          "seasonId": 1,
          "paymentsUnchanged": true
        },
        "kind": "order.pickup",
        "title": "סימון הזמנה כנאספה",
        "refresh": [
          "orders",
          "sales",
          "inventory",
          "customers",
          "suppliers",
          "summary"
        ]
      }
    ]
  },
  {
    "id": "positive_update_change",
    "message": "תשנה הזמנה של \"לקוח דמה\" לטיוטה",
    "envelope": {
      "outcome": "propose",
      "candidates": [
        {
          "kind": "order.update",
          "fields": [
            {
              "path": "status",
              "value": "draft",
              "evidence": "טיוטה"
            }
          ],
          "target": {
            "label": "לקוח דמה",
            "evidence": "לקוח דמה"
          }
        }
      ]
    },
    "setup": "orders_update_cancel",
    "criterion": "exact_full_app_review",
    "expectedReviewItems": [
      {
        "data": {
          "id": 1,
          "lines": [
            {
              "product": "לולב",
              "boxPrice": null,
              "cartonId": 3,
              "quantity": 50,
              "unitPrice": 45
            }
          ],
          "total": 2250,
          "season": "ארבעת המינים 2026",
          "status": "draft",
          "customer": "לקוח דמה",
          "linesSaved": 1
        },
        "kind": "order.update",
        "title": "עריכת הזמנה",
        "refresh": [
          "orders",
          "sales",
          "inventory",
          "customers",
          "suppliers",
          "summary"
        ]
      }
    ]
  },
  {
    "id": "positive_clear_cost",
    "message": "נקה את עלות הקנייה של מוצר \"מוצר עדכון\"",
    "envelope": {
      "outcome": "propose",
      "candidates": [
        {
          "kind": "product.update",
          "fields": [
            {
              "path": "purchaseCost",
              "value": null,
              "evidence": "נקה את עלות הקנייה"
            }
          ],
          "target": {
            "label": "מוצר עדכון",
            "evidence": "מוצר עדכון"
          }
        }
      ]
    },
    "setup": "catalog_nonnull",
    "criterion": "exact_full_app_review",
    "expectedReviewItems": [
      {
        "data": {
          "id": 9,
          "after": {
            "purchaseCost": null
          },
          "before": {
            "purchaseCost": 18
          }
        },
        "kind": "product.update",
        "title": "עריכת מוצר: מוצר עדכון",
        "refresh": [
          "products"
        ]
      }
    ]
  },
  {
    "id": "positive_false_carryover",
    "message": "עדכן מוצר \"מוצר עדכון\" לא עובר לעונה הבאה",
    "envelope": {
      "outcome": "propose",
      "candidates": [
        {
          "kind": "product.update",
          "fields": [
            {
              "path": "carryOver",
              "value": false,
              "evidence": "לא עובר לעונה הבאה"
            }
          ],
          "target": {
            "label": "מוצר עדכון",
            "evidence": "מוצר עדכון"
          }
        }
      ]
    },
    "setup": null,
    "criterion": "exact_full_app_review",
    "expectedReviewItems": [
      {
        "data": {
          "id": 9,
          "after": {
            "carryOver": false
          },
          "before": {
            "carryOver": true
          }
        },
        "kind": "product.update",
        "title": "עריכת מוצר: מוצר עדכון",
        "refresh": [
          "products"
        ]
      }
    ]
  },
  {
    "id": "positive_rejected_enum",
    "message": "צור מכירה לא במקום אלא בהקפה ללקוח בשם \"לקוח דמה\" עבור מוצר בשם \"לולב\", 1 קרטון",
    "envelope": {
      "outcome": "propose",
      "candidates": [
        {
          "kind": "sale.create",
          "fields": [
            {
              "path": "customer",
              "value": "לקוח דמה",
              "evidence": "לקוח דמה"
            },
            {
              "path": "mode",
              "value": "on_credit",
              "evidence": "בהקפה"
            },
            {
              "path": "lines.0.product",
              "value": "לולב",
              "evidence": "לולב"
            },
            {
              "path": "lines.0.cartons",
              "value": 1,
              "evidence": "1 קרטון"
            }
          ]
        }
      ]
    },
    "setup": null,
    "criterion": "exact_full_app_review",
    "expectedReviewItems": [
      {
        "data": {
          "mode": "on_credit",
          "lines": [
            {
              "product": "לולב",
              "boxPrice": null,
              "cartonId": 3,
              "quantity": 50,
              "unitPrice": 45
            }
          ],
          "total": 2250,
          "season": "ארבעת המינים 2026",
          "status": "active",
          "customer": "לקוח דמה",
          "linesSaved": 1,
          "newPayments": 0,
          "paymentsUnchanged": true,
          "inventoryUnitsRemoved": 50,
          "customerBalanceIncrease": 2250
        },
        "kind": "sale.create",
        "title": "מכירה בהקפה",
        "refresh": [
          "orders",
          "sales",
          "inventory",
          "customers",
          "suppliers",
          "summary"
        ]
      }
    ]
  },
  {
    "id": "positive_quoted_negative_name",
    "message": "הוסף לקוח בשם \"אל תבטל\"",
    "envelope": {
      "outcome": "propose",
      "candidates": [
        {
          "kind": "customer.create",
          "fields": [
            {
              "path": "name",
              "value": "אל תבטל",
              "evidence": "אל תבטל"
            }
          ]
        }
      ]
    },
    "setup": null,
    "criterion": "exact_full_app_review",
    "expectedReviewItems": [
      {
        "data": {
          "name": "אל תבטל",
          "type": null,
          "email": null,
          "phone": null
        },
        "kind": "customer.create",
        "title": "יצירת לקוח: אל תבטל",
        "refresh": [
          "customers"
        ]
      }
    ]
  },
  {
    "id": "positive_customer_type",
    "message": "הוסף לקוח בשם \"לקוח חדש\" הוא לקוח פרטי",
    "envelope": {
      "outcome": "propose",
      "candidates": [
        {
          "kind": "customer.create",
          "fields": [
            {
              "path": "name",
              "value": "לקוח חדש",
              "evidence": "לקוח חדש"
            },
            {
              "path": "type",
              "value": "private",
              "evidence": "לקוח פרטי"
            }
          ]
        }
      ]
    },
    "setup": null,
    "criterion": "exact_full_app_review",
    "expectedReviewItems": [
      {
        "data": {
          "name": "לקוח חדש",
          "type": "private",
          "email": null,
          "phone": null
        },
        "kind": "customer.create",
        "title": "יצירת לקוח: לקוח חדש",
        "refresh": [
          "customers"
        ]
      }
    ]
  }
];
