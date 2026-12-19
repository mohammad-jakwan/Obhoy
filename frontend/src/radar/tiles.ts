// Where each district's tile sits in its division's grid on the Radar overview:
// [row, column], roughly as the districts lie on the map.

export const TILE_GRID: Record<string, { cols: number; rows: number; cells: Record<string, [number, number]> }> = {
  "dhaka": {
    "cols": 3,
    "rows": 5,
    "cells": {
      "tangail": [
        0,
        1
      ],
      "kishoreganj": [
        0,
        2
      ],
      "manikganj": [
        1,
        0
      ],
      "gazipur": [
        1,
        1
      ],
      "narsingdi": [
        1,
        2
      ],
      "rajbari": [
        2,
        0
      ],
      "dhaka": [
        2,
        1
      ],
      "narayanganj": [
        2,
        2
      ],
      "faridpur": [
        3,
        0
      ],
      "munshiganj": [
        3,
        1
      ],
      "gopalganj": [
        4,
        0
      ],
      "madaripur": [
        4,
        1
      ],
      "shariatpur": [
        4,
        2
      ]
    }
  },
  "chattogram": {
    "cols": 3,
    "rows": 5,
    "cells": {
      "bandarban": [
        3,
        2
      ],
      "brahmanbaria": [
        0,
        0
      ],
      "chandpur": [
        1,
        0
      ],
      "chattogram": [
        3,
        1
      ],
      "cumilla": [
        0,
        1
      ],
      "coxsbazar": [
        4,
        2
      ],
      "feni": [
        2,
        1
      ],
      "khagrachhari": [
        1,
        1
      ],
      "lakshmipur": [
        2,
        0
      ],
      "noakhali": [
        3,
        0
      ],
      "rangamati": [
        2,
        2
      ]
    }
  },
  "rajshahi": {
    "cols": 3,
    "rows": 4,
    "cells": {
      "bogura": [
        1,
        2
      ],
      "joypurhat": [
        0,
        1
      ],
      "naogaon": [
        1,
        1
      ],
      "natore": [
        2,
        1
      ],
      "chapainawabganj": [
        1,
        0
      ],
      "pabna": [
        3,
        2
      ],
      "rajshahi": [
        2,
        0
      ],
      "sirajganj": [
        2,
        2
      ]
    }
  },
  "khulna": {
    "cols": 3,
    "rows": 5,
    "cells": {
      "bagerhat": [
        4,
        2
      ],
      "chuadanga": [
        1,
        0
      ],
      "jashore": [
        2,
        1
      ],
      "jhenaidah": [
        1,
        1
      ],
      "khulna": [
        3,
        1
      ],
      "kushtia": [
        0,
        1
      ],
      "magura": [
        1,
        2
      ],
      "meherpur": [
        0,
        0
      ],
      "narail": [
        2,
        2
      ],
      "satkhira": [
        4,
        1
      ]
    }
  },
  "barishal": {
    "cols": 3,
    "rows": 2,
    "cells": {
      "barguna": [
        1,
        0
      ],
      "barishal": [
        0,
        1
      ],
      "bhola": [
        1,
        2
      ],
      "jhalokati": [
        0,
        2
      ],
      "patuakhali": [
        1,
        1
      ],
      "pirojpur": [
        0,
        0
      ]
    }
  },
  "sylhet": {
    "cols": 3,
    "rows": 2,
    "cells": {
      "habiganj": [
        1,
        0
      ],
      "moulvibazar": [
        1,
        2
      ],
      "sunamganj": [
        0,
        0
      ],
      "sylhet": [
        0,
        2
      ]
    }
  },
  "rangpur": {
    "cols": 3,
    "rows": 4,
    "cells": {
      "dinajpur": [
        2,
        0
      ],
      "gaibandha": [
        3,
        2
      ],
      "kurigram": [
        2,
        2
      ],
      "lalmonirhat": [
        1,
        2
      ],
      "nilphamari": [
        1,
        1
      ],
      "panchagarh": [
        0,
        0
      ],
      "rangpur": [
        2,
        1
      ],
      "thakurgaon": [
        1,
        0
      ]
    }
  },
  "mymensingh": {
    "cols": 3,
    "rows": 2,
    "cells": {
      "jamalpur": [
        0,
        0
      ],
      "mymensingh": [
        1,
        1
      ],
      "netrokona": [
        1,
        2
      ],
      "sherpur": [
        0,
        1
      ]
    }
  }
};
